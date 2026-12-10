// Family-tree resolver: extractions -> people, person_obituaries, relationships.
//   bun family/resolver/index.ts
// See family/resolver/README.md for the method and the id scheme.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MERGE_MIN, writeQueue } from "./adjudicate";
import { Clusters } from "./clusters";
import { combineEdges, dropSameByContext, enforceIntegrity, inferSiblings, obituaryEdges, sameByContext, status, type Edge, type Integrity, type NodeEdge } from "./graph";
import { ADJ_OUT, loadBodyTexts, loadDecisions, loadExtractions, loadObituaries } from "./load";
import { buildObits, type Obit, type PNode } from "./model";
import { displayName, fold, surnameKey } from "./names";
import { writeReport } from "./report";
import {
  buildSubjectIndex,
  candidateId,
  coupleCandidates,
  duplicateCandidates,
  mentionMentionCandidates,
  mentionSubjectCandidates,
  nameFrequency,
  type Candidate,
  type Context,
} from "./score";
import { inserts } from "./sql";
import { OUT, dayToIso, hash32, round2 } from "./util";

const t0 = Date.now();
const log = (m: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

// ---------------------------------------------------------------- inputs
const rows = loadObituaries();
const texts = loadBodyTexts();
const ext = loadExtractions(new Set(rows.map((r) => r.id)));
const { decisions, warnings: decisionWarnings } = loadDecisions();
const warnings = [...ext.warnings, ...decisionWarnings];
log(`${rows.length} obituaries, ${ext.records.size} extractions from ${ext.files} files, ${decisions.size} decisions`);

const { nodes, obits } = buildObits(rows, texts, ext.records);
const ctx: Context = {
  nodes,
  obits,
  subjectIndex: buildSubjectIndex(obits),
  freq: nameFrequency(obits),
  decisions,
};
const cl = new Clusters(nodes);
log(`${nodes.length} nodes`);

// ---------------------------------------------------------------- merging
const allCandidates: Candidate[] = [];
const phaseStats: Record<string, { candidates: number; merged: number; adjudicated: number }> = {};

function applyAll(kind: string, cands: Candidate[]) {
  const st = (phaseStats[kind] ??= { candidates: 0, merged: 0, adjudicated: 0 });
  st.candidates += cands.length;
  allCandidates.push(...cands);
  cands.sort((x, y) => y.p - x.p || (x.id < y.id ? -1 : 1));
  let merged = 0;
  const dbg = (process.env.DEBUG_KEYS ?? "").split(",").filter(Boolean);
  for (const c of cands) {
    if (dbg.some((k) => nodes[c.a].key === k || nodes[c.b].key === k))
      console.log("DBG", kind, nodes[c.a].key, nodes[c.b].key, c.p.toFixed(2), cl.conflict(c.a, c.b, c.kind === "duplicate-subject", c.relax), c.for.join("; "), "||", c.against.join("; "));
    const d = decisions.get(c.id);
    if (d?.decision === "different" || d?.decision === "unsure") continue;
    const adjudicated = d?.decision === "same";
    if (!adjudicated && c.p < MERGE_MIN) continue;
    const pairs: [number, number][] = [[c.a, c.b], ...c.extra];
    const allow = c.kind === "duplicate-subject";
    if (pairs.every(([x, y]) => cl.same(x, y))) continue;
    const relax = c.relax ?? [];
    if (pairs.some(([x, y]) => !cl.same(x, y) && cl.conflict(x, y, allow, relax))) continue;
    const score = adjudicated ? Math.max(c.p, d?.confidence ?? 0.9, 0.86) : c.p;
    for (const [x, y] of pairs) {
      if (cl.same(x, y)) continue;
      cl.merge(x, y, { score, kind: c.kind, reasons: [...c.for, ...c.against], candidateId: c.id, adjudicated }, relax);
    }
    merged++;
    if (adjudicated) st.adjudicated++;
  }
  st.merged += merged;
  return merged;
}

applyAll("duplicate-subject", duplicateCandidates(ctx));
log(`duplicates: ${phaseStats["duplicate-subject"].merged} merged`);
applyAll("mention-subject", mentionSubjectCandidates(ctx, cl));
log(`mention -> subject: ${phaseStats["mention-subject"].merged} merged`);
// Duplicate notices also name the same relatives: merge those first, then
// iterate context merges until nothing changes.
for (let round = 1; round <= 5; round++) {
  const a = applyAll("mention-mention", mentionMentionCandidates(ctx, cl));
  const b = applyAll("couple", coupleCandidates(ctx, cl));
  log(`round ${round}: ${a} mention merges, ${b} couple merges`);
  if (a + b === 0) break;
}

// ---------------------------------------------------------------- people
const runDate = ext.newestMtime ? new Date(ext.newestMtime).toISOString() : new Date(0).toISOString();
let latestDay = 0;
for (const o of obits.values()) if (o.date) latestDay = Math.max(latestDay, o.date[1]);
const RECENT_DAYS = 3650; // survivors named within ten years of the newest notice count as living

interface Person {
  id: string;
  anchor: string;
  members: PNode[];
  row: (string | number | null)[];
  ownObit: string | null;
}

const personOfRoot = new Map<number, Person>();
const people: Person[] = [];
const idSeen = new Map<string, string>();

function obitOrder(o: Obit): number {
  return o.date ? o.date[0] : 1e9;
}

for (const root of cl.allRoots()) {
  const members = cl.members(root).map((i) => nodes[i]);
  const subjects = members.filter((n) => n.isSubject);
  let anchor: string;
  if (subjects.length) anchor = `subject:${subjects.map((s) => s.obit).sort()[0]}`;
  else {
    const first = members
      .slice()
      .sort(
        (x, y) =>
          obitOrder(obits.get(x.obit)!) - obitOrder(obits.get(y.obit)!) ||
          (x.obit < y.obit ? -1 : x.obit > y.obit ? 1 : 0) ||
          +x.ref!.slice(1) - +y.ref!.slice(1),
      )[0];
    anchor = `mention:${first.obit}#${first.ref}`;
  }
  const id = "p_" + hash32(anchor, 16);
  if (idSeen.has(id)) throw new Error(`person id collision: ${anchor} vs ${idSeen.get(id)}`);
  idSeen.set(id, anchor);
  const p: Person = { id, anchor, members, row: [], ownObit: null };
  p.row = personRow(p, subjects);
  personOfRoot.set(root, p);
  people.push(p);
}
people.sort((a, b) => (a.id < b.id ? -1 : 1));

function mostCommon(vals: (string | null | undefined)[]): string | null {
  const counts = new Map<string, { v: string; n: number }>();
  for (const v of vals) {
    if (!v) continue;
    const k = fold(v);
    const c = counts.get(k);
    if (c) c.n++;
    else counts.set(k, { v, n: 1 });
  }
  let best: { v: string; n: number } | null = null;
  for (const c of counts.values()) if (!best || c.n > best.n) best = c;
  return best?.v ?? null;
}

function personRow(p: Person, subjects: PNode[]): (string | number | null)[] {
  const ms = p.members;
  const mentions = ms.filter((n) => !n.isSubject);
  const byDateDesc = mentions.slice().sort((x, y) => obitOrder(obits.get(y.obit)!) - obitOrder(obits.get(x.obit)!));
  // The person's own notice: the subject obituary with the most text.
  let own: PNode | null = null;
  for (const s of subjects) {
    const len = obits.get(s.obit)!.text.length;
    if (!own || len > obits.get(own.obit)!.text.length) own = s;
  }
  p.ownObit = own?.obit ?? null;
  const pick = <T,>(f: (n: PNode) => T | null | undefined): T | null => {
    for (const n of [...(own ? [own] : []), ...subjects, ...byDateDesc]) {
      const v = f(n);
      if (v !== null && v !== undefined && v !== "") return v;
    }
    return null;
  };
  // Given names: the subject's, else the fullest form any notice gives.
  const given = own?.given ?? mentions.map((n) => n.given).filter(Boolean).sort((a, b) => b!.split(" ").length - a!.split(" ").length || b!.length - a!.length)[0] ?? null;
  const surname = pick((n) => n.surname);
  let maiden = own?.maiden ?? mostCommon(ms.map((n) => n.maiden).filter((m) => m && surnameKey(m) !== surnameKey(surname)));
  if (maiden && surnameKey(maiden) === surnameKey(surname)) maiden = null;
  const nicks: string[] = [];
  for (const n of ms) for (const k of n.nicknames) if (!nicks.some((x) => fold(x) === fold(k))) nicks.push(k);
  const sexVotes = ms.map((n) => n.sex).filter(Boolean);
  const sex = own?.sex ?? (sexVotes.length ? (sexVotes.filter((s) => s === "M").length >= sexVotes.length / 2 ? "M" : "F") : null);
  let isDeceased: number | null = null;
  if (subjects.length || ms.some((n) => n.deceased === true)) isDeceased = 1;
  else {
    const alive = ms.filter((n) => n.deceased === false).map((n) => obits.get(n.obit)!.date?.[1] ?? 0);
    if (alive.length && latestDay - Math.max(...alive) <= RECENT_DAYS) isDeceased = 0;
  }
  const fallback = own?.fullName ?? mostCommon(ms.map((n) => n.fullName)) ?? "Unknown";
  return [
    p.id,
    displayName({ given_names: given, surname, maiden_name: maiden, nicknames: nicks, fallback }),
    given,
    surname,
    maiden,
    nicks.length ? JSON.stringify(nicks) : null,
    sex,
    pick((n) => n.birthDate),
    pick((n) => n.birthPlace),
    own?.deathDate ?? pick((n) => n.deathDate),
    pick((n) => n.deathPlace),
    pick((n) => n.residence),
    isDeceased,
    p.ownObit,
    runDate,
  ];
}

const personOf = (i: number) => personOfRoot.get(cl.find(i))!.id;
const anchorObit = new Map(people.map((p) => [p.id, p.anchor.startsWith("subject:") ? p.anchor.slice(8) : null]));
const memb = (i: number) => {
  const n = nodes[i];
  if (n.isSubject && anchorObit.get(personOf(i)) === n.obit) return 1;
  return cl.membership.get(i) ?? 1;
};

// ---------------------------------------------------------------- edges
const nodeEdges: NodeEdge[] = [];
for (const o of obits.values()) nodeEdges.push(...obituaryEdges(o));
const integ: Integrity = { selfEdges: 0, sameByContext: 0, sameByContextPeople: 0, contradictions: 0, cycleEdges: 0, extraParents: 0, belowThreshold: 0 };
const edgeMap = combineEdges(nodeEdges, personOf, memb, integ);
inferSiblings(edgeMap);
// A person never is their own sibling or parent, even under two unmerged records.
const blocked = (a: number, b: number) => decisions.get(candidateId(nodes, a, b))?.decision === "different";
dropSameByContext(edgeMap, sameByContext(obits, personOf, cl, blocked), integ);
log(`one person under two records: ${integ.sameByContext} sibling/parent edges dropped (${integ.sameByContextPeople} people)`);
enforceIntegrity(edgeMap, integ);
const edges: Edge[] = [...edgeMap.values()].sort((x, y) => (x.a + x.b + x.type < y.a + y.b + y.type ? -1 : 1));
log(`${people.length} people, ${edges.length} edges`);

// ---------------------------------------------------------------- SQL
const personObits = new Map<string, (string | null)[]>();
for (const n of nodes) {
  const pid = personOf(n.idx);
  const role = n.isSubject ? "subject" : "mentioned";
  const k = `${pid}|${n.obit}|${role}`;
  if (!personObits.has(k)) personObits.set(k, [pid, n.obit, role, n.isSubject ? null : n.relationText]);
}

const stmts: string[] = [
  "-- Generated by family/resolver (bun family/resolver/index.ts). Do not edit.",
  "-- Full replacement of the family-tree tables; safe to re-run.",
  "DELETE FROM relationships;",
  "DELETE FROM person_obituaries;",
  "DELETE FROM people;",
  "DELETE FROM obituary_extractions;",
];
stmts.push(
  ...inserts(
    "obituary_extractions",
    ["obituary_id", "data", "schema_version", "extractor", "extracted_at"],
    [...ext.records.values()].sort((a, b) => (a.data.obituary_id < b.data.obituary_id ? -1 : 1)).map((r) => [r.data.obituary_id, r.raw, 1, r.extractor, r.extracted_at]),
  ),
  ...inserts(
    "people",
    ["id", "display_name", "given_names", "surname", "maiden_name", "nicknames", "sex", "birth_date", "birth_place", "death_date", "death_place", "residence", "is_deceased", "obituary_id", "updated_at"],
    people.map((p) => p.row),
  ),
  ...inserts("person_obituaries", ["person_id", "obituary_id", "role", "relation"], [...personObits.values()].sort((a, b) => (a.join("|") < b.join("|") ? -1 : 1))),
  ...inserts(
    "relationships",
    ["person_a", "person_b", "type", "qualifier", "confidence", "status", "evidence"],
    edges.map((e) => [e.a, e.b, e.type, e.qualifier, round2(e.confidence), status(round2(e.confidence)), JSON.stringify(e.evidence)]),
  ),
);
const outSql = join(OUT, "resolved.sql");
mkdirSync(OUT, { recursive: true });
writeFileSync(outSql, stmts.join("\n") + "\n");
log(`wrote ${outSql} (${stmts.length} statements)`);

// ---------------------------------------------------------------- queue, logs, report
const queue = writeQueue(ctx, cl, allCandidates);
log(`queue: ${queue.queued} items in ${queue.shards} shards (${queue.inProgress} in progress, ${queue.decided} decided)`);

mkdirSync(join(ADJ_OUT, "log"), { recursive: true });
writeFileSync(
  join(ADJ_OUT, "log", "merges.jsonl"),
  cl.merges
    .map((m) =>
      JSON.stringify({
        candidate: m.candidateId,
        kind: m.kind,
        score: round2(m.score),
        adjudicated: m.adjudicated,
        a: nodes[m.a].key,
        a_name: nodes[m.a].fullName,
        b: nodes[m.b].key,
        b_name: nodes[m.b].fullName,
        person: personOf(m.a),
        evidence: m.reasons,
      }),
    )
    .join("\n") + "\n",
);

writeReport({
  rows,
  obits,
  nodes,
  people,
  edges,
  cl,
  personOf,
  phaseStats,
  integ,
  queue,
  warnings,
  extractions: ext.records.size,
  extractionFiles: ext.files,
  decisions: decisions.size,
  candidates: allCandidates,
  runDate,
  latestNotice: latestDay ? dayToIso(latestDay) : null,
});
log(`wrote ${join(OUT, "resolve-report.md")}`);
if (warnings.length) log(`${warnings.length} warnings (see report)`);

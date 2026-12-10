// Family-tree resolver: extractions -> people, person_obituaries, relationships.
//   bun family/resolver/index.ts
// See family/resolver/README.md for the method and the id scheme.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MERGE_MIN, writeQueue } from "./adjudicate";
import { Clusters } from "./clusters";
import { detectConflicts, judgeRows, loadJudgeDecisions, mkConflict, writeConflictQueue, type Conflict } from "./conflicts";
import { fanPass, levelOf, RANK, relId, supportRows, type EvidenceCtx, type PersonInfo, type RelState } from "./evidence";
import { writeEvidenceReport } from "./evidence_report";
import { loadDuplicateCouples, loadExternal } from "./external";
import { combineEdges, DIRECT_BASIS, dropSameByContext, enforceIntegrity, inferSiblings, obituaryEdges, sameByContext, status, type Edge, type Integrity, type NodeEdge } from "./graph";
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
import { OUT, dayRange, dayToIso, hash32, round2, yearOf } from "./util";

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

// Evidence (family/RESEARCH-PLAN.md Phase A): every relationship carries its
// supporting notices as evidence rows and gets a proof level.
const ekey = (e: Edge) => `${e.a}|${e.b}|${e.type}`;
const relOf = (e: Edge) => relId(e.a, e.b, e.type);
const evctx: EvidenceCtx = { nodes, obits, personOf, runDate };
const pinfo = new Map<string, PersonInfo>();
for (const p of people) {
  const subj = p.members.filter((n) => n.isSubject);
  const by = yearOf(p.row[7] as string | null);
  let birth: [number, number] | null = by ? [by, by] : null;
  for (const n of subj) if (!birth && n.birthYear) birth = n.birthYear;
  pinfo.set(p.id, {
    id: p.id,
    name: String(p.row[1]),
    sex: p.row[6] as "M" | "F" | null,
    members: p.members,
    ownObits: [...new Set(subj.map((n) => n.obit))].sort(),
    birth,
    death: dayRange(p.row[9] as string | null),
  });
}
const external = loadExternal();
const judged = loadJudgeDecisions();
warnings.push(...external.warnings, ...judged.warnings);
log(`external: ${external.rows.length} evidence rows, ${external.conclusions.size} conclusions from ${external.files.length} files; judges: ${judged.decisions.size} decisions`);

const states = new Map<string, RelState>();
function stateOf(e: Edge): RelState {
  const id = relOf(e);
  let st = states.get(id);
  if (!st) states.set(id, (st = { rel_id: id, edge: e, rows: [], conflicts: [] }));
  else st.edge = e;
  return st;
}
// A judged or researched "disproven" takes the edge out of the structure; it is kept for the record.
const disprovenByDecision = (rel: string) => {
  const j = judged.decisions.get(rel);
  if (j) return j.level === "disproven";
  return external.conclusions.get(rel)?.level === "disproven";
};
const removed = new Map<string, Edge>();
function remove(e: Edge) {
  const k = ekey(e);
  edgeMap.delete(k);
  const prev = removed.get(k);
  if (prev) {
    for (const sp of e.support) if (!prev.support.some((x) => x.obit === sp.obit)) prev.support.push(sp);
  } else removed.set(k, e);
}
const removeDecided = () => {
  for (const e of [...edgeMap.values()]) if (disprovenByDecision(relOf(e))) remove(e);
};

// Within-archive FAN pass for parent links resting on a surname grouping alone.
const fan = fanPass(evctx, edgeMap, relOf, pinfo);
const conflicts: Conflict[] = [];
for (const f of fan) {
  const st = stateOf(f.edge);
  st.rows.push(...f.rows);
  st.fan = { outcome: f.outcome, argument: f.argument };
  const j = judged.decisions.get(f.rel_id);
  if (f.outcome === "disproven" && (!j || j.level === "disproven")) remove(f.edge);
  if (f.outcome === "conflict") conflicts.push(mkConflict("fan-contradiction", f.edge.b, f.argument ?? "", [f.rel_id]));
}
log(`FAN: ${fan.length} surname-only parent links checked`);
removeDecided();
inferSiblings(edgeMap);
removeDecided();
// A person never is their own sibling or parent, even under two unmerged records.
const blocked = (a: number, b: number) => decisions.get(candidateId(nodes, a, b))?.decision === "different";
const samePerson = dropSameByContext(edgeMap, sameByContext(obits, personOf, cl, blocked), integ);
for (const d of samePerson) {
  const st = stateOf(d.edge);
  const [x, y] = [pinfo.get(d.edge.a)!.name, pinfo.get(d.edge.b)!.name];
  st.ruleDisproven = `${x} and ${y} are one person under two records: one is named as a ${d.edge.type === "parent" ? "parent or child" : "sibling"} of a notice's subject whose own family notices name the other in the inverse relation, with names, sex and dates agreeing. A person cannot be their own ${d.edge.type}.`;
  remove(d.edge);
}
log(`one person under two records: ${integ.sameByContext} sibling/parent edges dropped (${integ.sameByContextPeople} people)`);
// One person with more than two natural parents: remember the groups before integrity picks two.
const extraGroups = new Map<string, Edge[]>();
for (const e of edgeMap.values())
  if (e.type === "parent" && (!e.qualifier || e.qualifier === "adoptive")) (extraGroups.get(e.b) ?? extraGroups.set(e.b, []).get(e.b)!).push(e);
for (const [c, list] of extraGroups) if (list.length <= 2) extraGroups.delete(c);
const hasDirect = (e: Edge) => e.support.some((s) => DIRECT_BASIS.has(s.basis));
// Competing edges: a decided proof level first, then direct evidence, then the model's confidence.
const decidedLevel = (e: Edge) => judged.decisions.get(relOf(e))?.level ?? external.conclusions.get(relOf(e))?.level;
const integrityRank = (e: Edge) => {
  const d = decidedLevel(e);
  return d ? 10 + RANK[d] : hasDirect(e) ? 1 : 0;
};
const integrityDropped = enforceIntegrity(edgeMap, integ, integrityRank);
let extraResolved = 0;
for (const [child, list] of extraGroups) {
  const kept = list.filter((e) => edgeMap.has(ekey(e)));
  const gone = list.filter((e) => !edgeMap.has(ekey(e)) && !removed.has(ekey(e)));
  if (!gone.length) continue;
  for (const e of list) stateOf(e);
  if (kept.length === 2 && kept.every(hasDirect) && gone.every((e) => !hasDirect(e))) {
    for (const e of gone) {
      const why = e.support.map((s) => s.why).slice(0, 2).join("; ");
      stateOf(e).ruleDisproven = `${pinfo.get(e.a)!.name} was only inferred to be a parent of ${pinfo.get(child)!.name} (${why}). Notices state directly that ${kept.map((k) => pinfo.get(k.a)!.name).join(" and ")} are the parents, and nobody has a third natural parent, so the inference is rejected.`;
      remove(e);
      extraResolved++;
    }
  } else {
    const names = list.map((e) => pinfo.get(e.a)!.name).join(", ");
    conflicts.push(mkConflict("extra-parents", child, `${pinfo.get(child)!.name} has ${list.length} natural parents named across notices: ${names}`, list.map(relOf)));
  }
}
const edges: Edge[] = [...edgeMap.values()].sort((x, y) => (x.a + x.b + x.type < y.a + y.b + y.type ? -1 : 1));
log(`${people.length} people, ${edges.length} edges; ${removed.size} kept as disproven`);

// Evidence rows, conflicts, proof levels.
for (const e of [...edges, ...[...removed].filter(([k]) => !edgeMap.has(k)).map(([, e]) => e)]) {
  const st = stateOf(e);
  st.rows.unshift(...supportRows(evctx, st.rel_id, e));
}
for (const st of states.values()) if (!st.rows.some((r) => r.stage === "obituary")) st.rows.unshift(...supportRows(evctx, st.rel_id, st.edge));
let externalUnmatched = 0;
for (const r of [...external.rows, ...judgeRows(evctx, judged, runDate)]) {
  const st = states.get(r.rel_id);
  if (st) st.rows.push(r);
  else if (r.stage === "research") externalUnmatched++;
}
for (const [rel, c] of external.conclusions) {
  const st = states.get(rel);
  if (st) st.research = c;
}
for (const [rel, d] of judged.decisions) {
  const st = states.get(rel);
  if (st) st.judge = d;
}
conflicts.push(...detectConflicts(evctx, edges, relOf, pinfo));
for (const st of states.values())
  if (st.rows.some((r) => r.stage === "research" && r.verdict === "contradicts"))
    conflicts.push(mkConflict("external-contradiction", st.edge.a, `an external record contradicts it: ${st.rows.find((r) => r.stage === "research" && r.verdict === "contradicts")!.citation}`, [st.rel_id]));
const conflictById = new Map<string, Conflict>();
for (const c of conflicts) conflictById.set(c.id, c);
for (const c of conflictById.values()) for (const r of c.rels) states.get(r)?.conflicts.push({ id: c.id, kind: c.kind, summary: c.summary });
const inTree = new Set(edges.map(relOf));
const emitted: RelState[] = [];
for (const e of edges) emitted.push(states.get(relOf(e))!);
for (const [k, e] of removed) {
  if (edgeMap.has(k)) continue;
  emitted.push(states.get(relOf(e))!);
}
emitted.sort((x, y) => (x.rel_id < y.rel_id ? -1 : 1));
const levels = new Map(emitted.map((st) => [st.rel_id, levelOf(st)]));
for (const [k, e] of removed) {
  if (edgeMap.has(k)) continue;
  const lv = levels.get(relOf(e))!;
  if (lv.level !== "disproven") {
    warnings.push(`${relOf(e)} was removed from the tree but its level is ${lv.level}; kept as disproven`);
    levels.set(relOf(e), { level: "disproven", argument: lv.argument ?? "Removed by a decision.", setBy: lv.setBy });
  }
}
const cqueue = writeConflictQueue({ ctx: evctx, states, inTree, people: pinfo }, [...conflictById.values()], judged);
log(`conflicts: ${conflictById.size} found, ${cqueue.queued} queued in ${cqueue.shards} shards (${cqueue.decided} decided, ${cqueue.inProgress} in progress)`);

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
  "DELETE FROM relationship_evidence;",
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
    ["person_a", "person_b", "type", "qualifier", "confidence", "status", "evidence", "rel_id", "proof_level", "proof_argument"],
    emitted.map((st) => {
      const e = st.edge, lv = levels.get(st.rel_id)!;
      return [e.a, e.b, e.type, e.qualifier, round2(e.confidence), status(round2(e.confidence)), JSON.stringify(e.evidence), st.rel_id, lv.level, lv.argument];
    }),
  ),
  ...inserts(
    "relationship_evidence",
    ["rel_id", "source_type", "obituary_id", "citation", "url", "quote", "verdict", "source_class", "information", "evidence", "added_by", "added_at"],
    emitted.flatMap((st) =>
      st.rows.map((r) => [r.rel_id, r.source_type, r.obituary_id, r.citation, r.url, r.quote, r.verdict, r.source_class, r.information, r.evidence, r.added_by, r.added_at]),
    ),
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
writeEvidenceReport({ emitted, levels, states, conflicts: [...conflictById.values()], cqueue, fan, external, externalUnmatched, judged, extraResolved, samePerson: samePerson.length, integrityDropped, pinfo, dupCouples: loadDuplicateCouples(warnings), runDate });
log(`wrote ${join(OUT, "evidence-report.md")}`);

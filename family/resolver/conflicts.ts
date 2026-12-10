// Conflicting evidence: detection rules, the judging queue (family/CONFLICTS.md)
// and the judges' decisions (proof levels + written arguments per relationship).
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { LEVELS, levelOf, obitCitation, obitRow, type Decided, type EvidenceCtx, type EvRow, type PersonInfo, type ProofLevel, type RelState } from "./evidence";
import type { Edge } from "./graph";
import type { Obit } from "./model";
import { dayToIso, hash32, WORK } from "./util";

/** Queue, claims and decisions. Independent of RESOLVER_OUT_DIR so agents always find it. */
export const CONFLICTS = process.env.RESOLVER_CONFLICTS_DIR ? resolve(process.env.RESOLVER_CONFLICTS_DIR) : join(WORK, "conflicts");
export const SHARD_SIZE = 20;
const ABANDON_MS = 3 * 3600_000;

export type ConflictKind =
  | "multiple-spouses"
  | "extra-parents"
  | "same-sex-parents"
  | "sex-role"
  | "chronology"
  | "fan-contradiction"
  | "external-contradiction";

export interface Conflict {
  id: string;
  kind: ConflictKind;
  focus: string; // person id the conflict is about
  summary: string;
  rels: string[]; // relationships at stake (rel_ids), in or out of the tree
}

export function conflictId(kind: string, focus: string, rels: string[]): string {
  return "c_" + hash32(`${kind}|${focus}|${[...rels].sort().join(",")}`, 12);
}

export function mkConflict(kind: ConflictKind, focus: string, summary: string, rels: string[]): Conflict {
  const r = [...new Set(rels)].sort();
  return { id: conflictId(kind, focus, r), kind, focus, summary, rels: r };
}

const natural = (e: Edge) => e.type === "parent" && (!e.qualifier || e.qualifier === "adoptive");
const MALE = /^(step-?)?(sons?|brothers?|husband|father|grandsons?|grandfather|nephews?|uncles?|boyfriend)\b/;
const FEMALE = /^(step-?)?(daughters?|sisters?|wife|mother|granddaughters?|grandmother|nieces?|aunts?|girlfriend)\b/;
const MIXED = /\b(sons?|brothers?|husband|father|grandsons?|grandfather|nephews?|uncles?)\b.*\b(daughters?|sisters?|wife|mother|granddaughters?|grandmother|nieces?|aunts?)\b|\b(daughters?|sisters?|wife|mother|granddaughters?|grandmother|nieces?|aunts?)\b.*\b(sons?|brothers?|husband|father|grandsons?|grandfather|nephews?|uncles?)\b/;
/** The relation word a notice uses for a relative, or null when the wording describes the subject ("son of", "father to"). */
function leadWord(relationText: string | null): string | null {
  let t = (relationText ?? "").toLowerCase().trim();
  if (/\b(of|to)\b|['’]s\b/.test(t)) return null; // "son of …", "father to …", "father's spouse"
  for (let prev = ""; prev !== t; ) {
    prev = t;
    t = t.replace(/^(his|her|their|the|late|beloved|dear|loving|only|special|one|two|three|four|five)\s+/, "");
  }
  return t;
}

/**
 * Conflicts among the final edges: 3+ current spouses, two natural parents of
 * one sex, a relation word that contradicts the person's sex, and impossible
 * chronology (parent under 12 or over 55/75 at the birth, child born after the
 * parent's death).
 */
export function detectConflicts(
  ctx: EvidenceCtx,
  edges: Edge[],
  relOf: (e: Edge) => string,
  people: Map<string, PersonInfo>,
): Conflict[] {
  const out: Conflict[] = [];
  const name = (p: string) => people.get(p)?.name ?? p;
  // Multiple current spouses.
  const spouses = new Map<string, Edge[]>();
  for (const e of edges)
    if (e.type === "spouse" && !e.qualifier) for (const p of [e.a, e.b]) (spouses.get(p) ?? spouses.set(p, []).get(p)!).push(e);
  for (const [p, list] of spouses)
    if (list.length >= 3) out.push(mkConflict("multiple-spouses", p, `${name(p)} has ${list.length} current (not former) spouses in the tree`, list.map(relOf)));
  // Natural parents.
  const parents = new Map<string, Edge[]>();
  for (const e of edges) if (natural(e)) (parents.get(e.b) ?? parents.set(e.b, []).get(e.b)!).push(e);
  for (const [c, list] of parents) {
    if (list.length !== 2) continue;
    const [x, y] = list.map((e) => people.get(e.a)!.sex);
    if (x && x === y) out.push(mkConflict("same-sex-parents", c, `${name(c)}'s two natural parents, ${name(list[0].a)} and ${name(list[1].a)}, are both ${x === "M" ? "men" : "women"}`, list.map(relOf)));
  }
  // Relation words against the person's sex.
  const byPair = new Map<string, Edge[]>();
  for (const e of edges) {
    const k = e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`;
    (byPair.get(k) ?? byPair.set(k, []).get(k)!).push(e);
  }
  const sexRole = new Map<string, { notes: string[]; rels: string[] }>();
  for (const o of ctx.obits.values()) {
    const S = ctx.personOf(o.subject.idx);
    for (const n of o.relatives) {
      const t = leadWord(n.relationText);
      if (!t) continue;
      const m = MALE.test(t), f = FEMALE.test(t);
      if (MIXED.test(t)) continue; // "brothers and sisters"
      if (m === f) continue;
      const P = ctx.personOf(n.idx);
      const sex = people.get(P)?.sex;
      if (!sex || (m ? "M" : "F") === sex) continue;
      const rels = (byPair.get(P < S ? `${P}|${S}` : `${S}|${P}`) ?? []).filter((e) => e.support.some((s) => s.obit === o.row.id)).map(relOf);
      if (!rels.length) continue;
      const x = sexRole.get(P) ?? { notes: [], rels: [] };
      x.notes.push(`called "${n.relationText}" in ${o.row.id} but recorded as ${sex === "M" ? "male" : "female"}`);
      x.rels.push(...rels);
      sexRole.set(P, x);
    }
  }
  for (const [p, x] of sexRole) out.push(mkConflict("sex-role", p, `${name(p)} is ${x.notes.slice(0, 3).join("; ")}`, x.rels));
  // Chronology.
  for (const e of edges) {
    if (!natural(e)) continue;
    const P = people.get(e.a)!, C = people.get(e.b)!;
    const notes: string[] = [];
    if (P.birth && C.birth) {
      const maxGap = C.birth[1] - P.birth[0], minGap = C.birth[0] - P.birth[1];
      const limit = P.sex === "F" ? 55 : 75;
      if (maxGap < 12) notes.push(`${P.name} (born ${P.birth[1]}) would have been ${Math.max(maxGap, 0)} or younger at ${C.name}'s birth (${C.birth[0]})`);
      else if (minGap > limit) notes.push(`${P.name} (born ${P.birth[1]}) would have been ${minGap} or older at ${C.name}'s birth (${C.birth[0]})`);
    }
    if (P.death && C.birth) {
      const deathYear = new Date(P.death[1] * 86_400_000).getUTCFullYear();
      if (C.birth[0] > deathYear + (P.sex === "F" ? 0 : 1)) notes.push(`${C.name} was born ${C.birth[0]}, after ${P.name} died (${dayToIso(P.death[1]).slice(0, 4)})`);
    }
    if (notes.length) out.push(mkConflict("chronology", e.b, notes.join("; "), [relOf(e)]));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Decisions

export interface JudgeInput {
  decisions: Map<string, Decided>; // by rel_id
  items: Set<string>; // decided item ids
  evidence: { rel_id: string; obituary_id: string; quote: string; verdict: "supports" | "contradicts"; evidence: EvRow["evidence"]; at: string }[];
  /** Judges' "this record is the same person as that one": merge hints for adjudication. */
  duplicates: { rel_id: string; same_as: string; item: string }[];
  warnings: string[];
}

export function loadJudgeDecisions(): JudgeInput {
  const res: JudgeInput = { decisions: new Map(), items: new Set(), evidence: [], duplicates: [], warnings: [] };
  const dir = join(CONFLICTS, "out");
  if (!existsSync(dir)) return res;
  for (const f of readdirSync(dir).sort()) {
    if (!f.endsWith(".json")) continue;
    let arr: unknown;
    try {
      arr = JSON.parse(readFileSync(join(dir, f), "utf8"));
    } catch {
      res.warnings.push(`conflicts/out/${f}: not valid JSON — skipped`);
      continue;
    }
    if (!Array.isArray(arr)) continue;
    const at = new Date(0).toISOString();
    for (const d of arr as { id?: string; conclusions?: { rel_id: string; proof_level: string; argument: string; duplicate_of?: string }[]; evidence?: JudgeInput["evidence"] }[]) {
      if (!d || typeof d.id !== "string") continue;
      res.items.add(d.id);
      for (const c of d.conclusions ?? []) {
        if (!c?.rel_id || !LEVELS.includes(c.proof_level as ProofLevel) || !c.argument?.trim()) {
          res.warnings.push(`conflicts/out/${f}: ${d.id}: bad conclusion — skipped`);
          continue;
        }
        const dup = typeof c.duplicate_of === "string" && c.duplicate_of ? c.duplicate_of : null;
        if (dup) res.duplicates.push({ rel_id: c.rel_id, same_as: dup, item: d.id });
        res.decisions.set(c.rel_id, {
          level: dup ? "disproven" : (c.proof_level as ProofLevel),
          argument: dup ? `Duplicate record: the person linked here is the same person as ${dup}, whose own link stands. ${c.argument.trim()}` : c.argument.trim(),
          by: `conflicts/out/${f}`,
        });
      }
      for (const ev of d.evidence ?? []) if (ev?.rel_id && ev.obituary_id && ev.quote) res.evidence.push({ ...ev, at });
    }
  }
  return res;
}

/** Judge-added evidence rows (statements in the notices the resolver missed). */
export function judgeRows(ctx: EvidenceCtx, j: JudgeInput, runDate: string): EvRow[] {
  const rows: EvRow[] = [];
  for (const ev of j.evidence) {
    const o = ctx.obits.get(ev.obituary_id);
    if (!o) continue;
    rows.push(
      obitRow(ctx, ev.rel_id, o, [], {
        evidence: ev.evidence === "direct" || ev.evidence === "negative" ? ev.evidence : "indirect",
        verdict: ev.verdict === "contradicts" ? "contradicts" : "supports",
        stage: "judge",
        added_by: "judge agent",
        quote: ev.quote,
      }),
    );
    rows[rows.length - 1].added_at = runDate;
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Queue

function excerpt(o: Obit, names: string[]): string {
  const t = o.text;
  if (!t) return "";
  if (t.length <= 2500) return t;
  const words = names.map((n) => n.toLowerCase()).filter((w) => w.length > 2);
  const sentences = t.split(/(?<=[.;!?])\s+/);
  const keep = sentences.filter((s, i) => i < 2 || words.some((w) => s.toLowerCase().includes(w)));
  let body = keep.join(" ");
  if (body.length > 3000) body = body.slice(0, 3000) + " …";
  return body;
}

export interface QueueCtx {
  ctx: EvidenceCtx;
  states: Map<string, RelState>; // every relationship we know, in the tree or not
  inTree: Set<string>;
  people: Map<string, PersonInfo>;
}

const reading = (e: Edge, name: (p: string) => string) =>
  e.type === "parent"
    ? `${name(e.a)} is a ${e.qualifier ? e.qualifier + " " : ""}parent of ${name(e.b)}`
    : e.type === "spouse"
      ? `${name(e.a)} and ${name(e.b)} are ${e.qualifier === "former" ? "former spouses" : e.qualifier === "partner" ? "partners" : "spouses"}`
      : `${name(e.a)} and ${name(e.b)} are ${e.qualifier ? e.qualifier + "-" : ""}siblings`;

const QUESTION: Record<ConflictKind, string> = {
  "multiple-spouses": "This person has three or more current spouses in the tree. Which marriages are real, which are former, and which come from a wrong identification?",
  "extra-parents": "More than two natural parents are named for this person across notices. Which are the parents?",
  "same-sex-parents": "This person's two natural parents in the tree are the same sex. Which link is wrong (or is one a step-parent)?",
  "sex-role": "A notice's relation word contradicts this person's recorded sex. Is the relationship right?",
  chronology: "The dates make this parent link impossible or very unlikely. Is the link right?",
  "fan-contradiction": "A child was placed under a parent by surname alone, and other notices in the family disagree. Who is the parent?",
  "external-contradiction": "An external record contradicts this relationship. Weigh it against the notices.",
};

export function queueItem(q: QueueCtx, c: Conflict) {
  const name = (p: string) => q.people.get(p)?.name ?? p;
  const rels = c.rels.map((r) => q.states.get(r)).filter((s): s is RelState => !!s);
  const persons = new Set<string>([c.focus]);
  for (const s of rels) persons.add(s.edge.a).add(s.edge.b);
  const noticeIds = new Set<string>();
  for (const p of persons) for (const o of q.people.get(p)?.ownObits ?? []) noticeIds.add(o);
  for (const s of rels) for (const r of s.rows) if (r.obituary_id) noticeIds.add(r.obituary_id);
  const names = [...persons].map((p) => q.people.get(p)?.members[0]?.givenToks[0] ?? "").filter(Boolean);
  const notices = [...noticeIds].sort().slice(0, 8).map((id) => {
    const o = q.ctx.obits.get(id)!;
    return {
      obituary_id: id,
      subject: o.row.name,
      funeral_home: o.row.funeral_home,
      death_date: o.row.passing_date ?? o.subject.deathDate,
      citation: obitCitation(o),
      text: excerpt(o, names),
    };
  });
  return {
    id: c.id,
    kind: c.kind,
    question: QUESTION[c.kind],
    conflict: c.summary,
    people: [...persons].sort().map((p) => {
      const x = q.people.get(p)!;
      return {
        id: p,
        name: x.name,
        sex: x.sex,
        birth_years: x.birth,
        death_date: x.death ? dayToIso(x.death[0]) : null,
        own_notices: x.ownObits,
      };
    }),
    relationships: rels.map((s) => {
      const lv = levelOf(s, { conflicts: false, fan: true, judges: false, research: true });
      return {
        rel_id: s.rel_id,
        reading: reading(s.edge, name),
        type: s.edge.type,
        qualifier: s.edge.qualifier,
        person_a: s.edge.a,
        person_b: s.edge.b,
        in_tree: q.inTree.has(s.rel_id),
        model_confidence: Math.round(s.edge.confidence * 100) / 100,
        level_without_conflict: lv.level,
        evidence: s.rows.slice(0, 12).map((r) => ({
          obituary_id: r.obituary_id,
          source_type: r.source_type,
          evidence: r.evidence,
          verdict: r.verdict,
          quote: r.quote,
          ...(r.obituary_id ? {} : { citation: r.citation }),
        })),
      };
    }),
    notices,
  };
}

function claimTimes(): Map<string, number> {
  const m = new Map<string, number>();
  const log = join(CONFLICTS, "claims.log");
  if (!existsSync(log)) return m;
  for (const line of readFileSync(log, "utf8").split("\n")) {
    const [ts, , shard] = line.trim().split(/\s+/);
    if (ts && shard) m.set(shard, Date.parse(ts));
  }
  return m;
}

export interface ConflictQueueResult {
  queued: number;
  shards: number;
  inProgress: number;
  decided: number;
  abandoned: number;
}

/** Rewrite conflicts/queue with every undecided, unclaimed conflict. */
export function writeConflictQueue(q: QueueCtx, conflicts: Conflict[], judged: JudgeInput): ConflictQueueResult {
  for (const d of ["queue", "claimed", "out"]) mkdirSync(join(CONFLICTS, d), { recursive: true });
  const claimed = new Set<string>();
  const outs = new Set(readdirSync(join(CONFLICTS, "out")).map((f) => f.replace(/\.json$/, "")));
  const at = claimTimes();
  let maxShard = 0, abandoned = 0;
  for (const d of ["claimed", "out"])
    for (const f of readdirSync(join(CONFLICTS, d))) {
      const m = f.match(/^c(\d+)\./);
      if (m) maxShard = Math.max(maxShard, +m[1]);
      if (d !== "claimed" || !f.endsWith(".jsonl")) continue;
      const shard = f.replace(/\.jsonl$/, "");
      if (!outs.has(shard) && Date.now() - (at.get(f) ?? 0) > ABANDON_MS) {
        abandoned++;
        continue;
      }
      for (const line of readFileSync(join(CONFLICTS, d, f), "utf8").split("\n"))
        if (line.trim())
          try {
            claimed.add((JSON.parse(line) as { id: string }).id);
          } catch {
            /* torn line */
          }
    }
  for (const f of readdirSync(join(CONFLICTS, "queue"))) if (f.endsWith(".jsonl")) rmSync(join(CONFLICTS, "queue", f));
  let decided = 0, inProgress = 0;
  const pending: Conflict[] = [];
  for (const c of conflicts) {
    if (judged.items.has(c.id) || c.rels.every((r) => judged.decisions.has(r))) {
      decided++;
      continue;
    }
    if (claimed.has(c.id)) {
      inProgress++;
      continue;
    }
    pending.push(c);
  }
  // Mix kinds so every shard is a sample of the queue; stable order within a kind.
  const byKind = new Map<string, Conflict[]>();
  for (const c of pending.sort((x, y) => (x.id < y.id ? -1 : 1))) (byKind.get(c.kind) ?? byKind.set(c.kind, []).get(c.kind)!).push(c);
  const order: Conflict[] = [];
  const lists = [...byKind.keys()].sort().map((k) => byKind.get(k)!);
  for (let i = 0; order.length < pending.length; i++) for (const l of lists) if (i < l.length) order.push(l[i]);
  let shards = 0;
  for (let i = 0; i < order.length; i += SHARD_SIZE) {
    const name = `c${String(maxShard + 1 + shards).padStart(4, "0")}.jsonl`;
    writeFileSync(join(CONFLICTS, "queue", name), order.slice(i, i + SHARD_SIZE).map((c) => JSON.stringify(queueItem(q, c))).join("\n") + "\n");
    shards++;
  }
  return { queued: order.length, shards, inProgress, decided, abandoned };
}


// Evidence and proof levels for relationships (family/RESEARCH-PLAN.md, Phase A;
// migrations/0005_relationship_evidence.sql). Every relationship gets
// evidence rows with citations, an evidence type per row and a Genealogical
// Proof Standard proof level.
import { createHash } from "node:crypto";
import { DIRECT_BASIS, namesFit, STRONG_BASIS, type Basis, type Edge, type Support } from "./graph";
import type { Obit, PNode } from "./model";
import { fold, looseMatch } from "./names";
import { quoteFor } from "./text";

export type ProofLevel = "proven" | "probable" | "possible" | "unproven" | "disproven";
export const LEVELS: ProofLevel[] = ["proven", "probable", "possible", "unproven", "disproven"];
export const RANK: Record<ProofLevel, number> = { disproven: 0, unproven: 1, possible: 2, probable: 3, proven: 4 };

/** 'r_' + first 16 hex of sha256("<person_a>|<person_b>|<type>"); family/research_units.py uses the same rule. */
export function relId(a: string, b: string, type: string): string {
  return "r_" + createHash("sha256").update(`${a}|${b}|${type}`).digest("hex").slice(0, 16);
}

export type Stage = "obituary" | "fan" | "judge" | "research";

export interface EvRow {
  rel_id: string;
  source_type: "obituary" | "vital_record" | "census" | "cemetery" | "newspaper" | "church" | "other";
  obituary_id: string | null;
  citation: string;
  url: string | null;
  quote: string | null;
  verdict: "supports" | "contradicts";
  source_class: "original" | "derivative" | "authored" | null;
  information: "primary" | "secondary" | "undetermined" | null;
  evidence: "direct" | "indirect" | "negative";
  added_by: "resolver" | "research agent" | "judge agent";
  added_at: string;
  // not emitted:
  stage: Stage;
  /** What a resolver row rests on (graph.ts Basis); strong indirect bases raise the rule level. */
  basis?: Basis;
  /** Independence: notices about one person count once ("notice:<subject person>"); external records by citation. */
  source: string;
}

export const SITE = process.env.SITE_URL ?? "https://miramichimemorials.ca";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function fmtDate(d: string | null | undefined): string | null {
  const m = d?.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/);
  if (!m) return null;
  if (m[3]) return `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}`;
  if (m[2]) return `${MONTHS[+m[2] - 1]} ${m[1]}`;
  return m[1];
}

export const obitUrl = (id: string) => `${SITE}/obituary/${encodeURIComponent(id)}`;

/** Evidence Explained style reference note for a funeral-home obituary as held in our archive. */
export function obitCitation(o: Obit): string {
  const died = fmtDate(o.row.passing_date ?? o.subject.deathDate);
  const posted = fmtDate(o.row.source_created_at?.slice(0, 10));
  const when = [died ? `died ${died}` : null, posted ? `posted ${posted}` : null].filter(Boolean).join(", ");
  return `${o.row.funeral_home} (Miramichi, New Brunswick), obituary of ${o.row.name}${when ? `, ${when}` : ""}; online copy, Miramichi Memorials (${obitUrl(o.row.id)}).`;
}

// Statements about the older generation are reported decades after the fact.
const OLDER = new Set(["parent", "grandparent", "great_grandparent", "parent_in_law", "aunt_uncle", "great_aunt_uncle"]);
function information(nodes: PNode[]): "primary" | "secondary" {
  return nodes.some((n) => !n.isSubject && OLDER.has(n.relation)) ? "secondary" : "primary";
}

export interface EvidenceCtx {
  nodes: PNode[];
  obits: Map<string, Obit>;
  personOf: (i: number) => string;
  runDate: string;
}

export function subjectPerson(ctx: EvidenceCtx, obit: string): string {
  return ctx.personOf(ctx.obits.get(obit)!.subject.idx);
}

const citeCache = new Map<string, string>();
function cite(o: Obit): string {
  let c = citeCache.get(o.row.id);
  if (!c) citeCache.set(o.row.id, (c = obitCitation(o)));
  return c;
}

export function obitRow(ctx: EvidenceCtx, rel: string, o: Obit, nodes: PNode[], opts: {
  evidence: EvRow["evidence"]; verdict?: EvRow["verdict"]; stage?: Stage; added_by?: EvRow["added_by"]; quote?: string;
}): EvRow {
  return {
    rel_id: rel,
    source_type: "obituary",
    obituary_id: o.row.id,
    citation: cite(o),
    url: obitUrl(o.row.id),
    quote: opts.quote ?? quoteFor(o, nodes),
    verdict: opts.verdict ?? "supports",
    source_class: "authored",
    information: information(nodes),
    evidence: opts.evidence,
    added_by: opts.added_by ?? "resolver",
    added_at: ctx.runDate,
    stage: opts.stage ?? "obituary",
    source: `notice:${subjectPerson(ctx, o.row.id)}`,
  };
}

/** One row per notice supporting the edge, with the words that carry it. */
export function supportRows(ctx: EvidenceCtx, rel: string, e: Edge): EvRow[] {
  return e.support.map((s: Support) =>
    ({ ...obitRow(ctx, rel, ctx.obits.get(s.obit)!, [ctx.nodes[s.a], ctx.nodes[s.b]], { evidence: DIRECT_BASIS.has(s.basis) ? "direct" : "indirect" }), basis: s.basis }),
  );
}

// ---------------------------------------------------------------------------
// Proof levels by rule

export interface RuleResult {
  level: ProofLevel;
  direct: number; // independent sources with direct supporting evidence
  strong: number; // independent sources with direct or strong indirect support
  reciprocal: boolean;
  argument: string | null; // written when strong indirect evidence carries the level
}

const STRONG_WORDS: Partial<Record<Basis, string>> = {
  "co-siblings": "name them together as siblings",
  "co-children": "name them together as children of one parent",
  "parents-of-siblings": "name this parent as the parent of siblings listed together",
};

/**
 * proven = direct evidence in 2+ independent sources, or direct + reciprocal
 * (each person's own notice bears on the link), or 2+ independent sources
 * with direct or strong indirect support (siblings or children named
 * together; the subject's parents and the full siblings listed with them);
 * probable = one such source; possible = weaker indirect evidence only
 * (surname grouping, the only spouse, a child's spouse). Conflicts are
 * applied by the caller.
 */
export function ruleLevel(rows: EvRow[], a: string, b: string): RuleResult {
  const sup = rows.filter((r) => r.verdict === "supports");
  const directSources = new Set(sup.filter((r) => r.evidence === "direct").map((r) => r.source));
  const strongRows = sup.filter((r) => r.evidence === "indirect" && r.basis && STRONG_BASIS.has(r.basis));
  const strongSources = new Set([...directSources, ...strongRows.map((r) => r.source)]);
  const own = (p: string) => sup.filter((r) => r.source === `notice:${p}`);
  const reciprocal =
    (own(a).some((r) => r.evidence === "direct") && own(b).length > 0) || (own(b).some((r) => r.evidence === "direct") && own(a).length > 0);
  const direct = directSources.size, strong = strongSources.size;
  const byDirect: ProofLevel = direct >= 2 || (direct >= 1 && reciprocal) ? "proven" : direct === 1 ? "probable" : sup.length ? "possible" : "unproven";
  const level: ProofLevel = byDirect === "proven" || strong >= 2 ? "proven" : strong >= 1 ? "probable" : byDirect;
  let argument: string | null = null;
  if (level !== byDirect) {
    const ids = [...new Set(strongRows.map((r) => r.obituary_id))].slice(0, 4).join(", ");
    const how = [...new Set(strongRows.map((r) => STRONG_WORDS[r.basis!]))].join("; ");
    const lead = level === "proven" ? `Proven by correlation: ${strong} independent notices (${ids}${direct ? ", with a direct statement" : ""})` : `Probable by correlation: notice ${ids}`;
    argument = `${lead} ${level === "proven" ? how : how.replace(/^name /, "names ").replace(/; name /g, "; names ")}. No conflicting evidence.`;
  }
  return { level, direct, strong, reciprocal, argument };
}

export interface Decided {
  level: ProofLevel;
  argument: string;
  by: string; // file it came from
}

/** Everything known about one relationship; the level is computed from it per stage. */
export interface RelState {
  rel_id: string;
  edge: Edge;
  rows: EvRow[];
  /** Conflict kinds this relationship is at stake in (open until judged). */
  conflicts: { id: string; kind: string; summary: string }[];
  /** Resolved by a conflict rule (extra parent beaten by direct evidence, one person under two records). */
  ruleDisproven?: string;
  fan?: { outcome: "upgraded" | "corroborated" | "disproven" | "conflict" | "none"; argument: string | null };
  judge?: Decided;
  research?: Decided & { contradicted: boolean };
}

export interface StageOpts {
  conflicts: boolean;
  fan: boolean;
  judges: boolean;
  research: boolean;
}
export const ALL: StageOpts = { conflicts: true, fan: true, judges: true, research: true };

export function levelOf(st: RelState, o: StageOpts = ALL): { level: ProofLevel; argument: string | null; setBy: string } {
  const rows = st.rows.filter(
    (r) => r.stage === "obituary" || (o.fan && r.stage === "fan") || (o.judges && r.stage === "judge") || (o.research && r.stage === "research"),
  );
  const rule = ruleLevel(rows, st.edge.a, st.edge.b);
  let level = rule.level;
  let argument: string | null = rule.argument;
  let setBy = "rule";
  if (o.fan && st.fan?.outcome === "corroborated" && level === "possible") {
    level = "probable";
    argument = st.fan.argument;
    setBy = "fan";
  }
  if (o.fan && st.fan?.outcome === "upgraded") {
    argument = st.fan.argument;
    setBy = "fan";
  }
  if (o.conflicts && st.ruleDisproven) {
    level = "disproven";
    argument = st.ruleDisproven;
    setBy = "conflict rule";
  }
  if (o.fan && st.fan?.outcome === "disproven") {
    level = "disproven";
    argument = st.fan.argument;
    setBy = "fan";
  }
  const judged = o.judges && st.judge;
  const researched = o.research && st.research;
  const open = (o.conflicts && st.conflicts.length > 0) || rows.some((r) => r.verdict === "contradicts" && r.stage !== "fan");
  if (open && !judged && level !== "disproven") {
    level = "unproven";
    const kinds = st.conflicts.map((c) => c.summary);
    if (rows.some((r) => r.verdict === "contradicts" && r.stage !== "fan")) kinds.push("a source contradicts it");
    argument = `Unresolved conflict: ${kinds.join("; ")}. Awaiting review.`;
    setBy = "conflict";
  }
  if (researched) {
    const r = st.research!;
    if (RANK[r.level] > RANK[level] || (RANK[r.level] < RANK[level] && (r.contradicted || r.level === "disproven")) || (open && !judged)) {
      level = r.level;
      argument = r.argument;
      setBy = "research";
    }
  }
  if (judged) {
    level = st.judge!.level;
    argument = st.judge!.argument;
    setBy = "judge";
  }
  return { level, argument, setBy };
}

// ---------------------------------------------------------------------------
// Within-archive FAN pass for surname-only links

export interface PersonInfo {
  id: string;
  name: string;
  sex: "M" | "F" | null;
  members: PNode[];
  ownObits: string[]; // subject notices
  birth: [number, number] | null; // years
  death: [number, number] | null; // day numbers
}

export interface FanResult {
  rel_id: string;
  edge: Edge;
  outcome: "upgraded" | "corroborated" | "disproven" | "conflict" | "none";
  argument: string | null;
  rows: EvRow[];
  relation: string; // the via relation, for the report
}

const naturalParents = (o: Obit) => o.relatives.filter((r) => r.relation === "parent" && (!r.qualifier || r.qualifier === "adoptive"));
const naturalChildren = (o: Obit) => o.relatives.filter((r) => r.relation === "child" && (!r.qualifier || r.qualifier === "adoptive"));
const firstNames = (n: PNode) => [n.givenToks[0], ...n.nicknames.map(fold)].filter(Boolean) as string[];
const allNames = (n: PNode) => [...n.givenToks, ...n.nicknames.map(fold)];
/** Lenient on purpose: a near-miss must never count as negative evidence (surnames change, hyphens come and go). */
const givenFit = (x: PNode, y: PNode) =>
  firstNames(x).some((a) => allNames(y).some((b) => looseMatch(a, b))) || firstNames(y).some((a) => allNames(x).some((b) => looseMatch(a, b)));
const fits = (x: PNode, ys: PNode[]) => ys.some((y) => namesFit(x, y) || namesFit(y, x) || givenFit(x, y));
const listNames = (ns: PNode[]) => ns.slice(0, 8).map((n) => n.fullName).join(", ") + (ns.length > 8 ? ", …" : "");

/**
 * A parent link resting only on a surname grouping ("grandchildren Josh, Jeremy
 * and Cole Moar" filed under daughter Carmen Moar) is tested against other
 * notices in the archive: the parent's own notice (does it name this child?),
 * the child's own notice (does it name this parent?), and the child's
 * siblings' notices (do they name this parent?).
 */
export function fanPass(
  ctx: EvidenceCtx,
  edges: Map<string, Edge>,
  relOf: (e: Edge) => string,
  people: Map<string, PersonInfo>,
): FanResult[] {
  const out: FanResult[] = [];
  const siblingsOf = new Map<string, string[]>();
  for (const e of edges.values()) {
    if (e.type !== "sibling" || e.qualifier || !e.support.some((s) => DIRECT_BASIS.has(s.basis))) continue;
    (siblingsOf.get(e.a) ?? siblingsOf.set(e.a, []).get(e.a)!).push(e.b);
    (siblingsOf.get(e.b) ?? siblingsOf.set(e.b, []).get(e.b)!).push(e.a);
  }
  for (const e of edges.values()) {
    if (e.type !== "parent" || e.qualifier) continue;
    if (e.support.some((s) => DIRECT_BASIS.has(s.basis)) || !e.support.some((s) => s.basis === "via-surname")) continue;
    const rel = relOf(e);
    const V = people.get(e.a)!, G = people.get(e.b)!;
    const via = e.support.find((s) => s.basis === "via-surname")!;
    const relation = `${ctx.nodes[via.a].relation}>${ctx.nodes[via.b].relation}`;
    const rows: EvRow[] = [];
    const up: string[] = [], against: string[] = [], sibUp: string[] = [], sibAgainst: string[] = [];
    // 1. The parent's own notice.
    for (const ov of V.ownObits) {
      const o = ctx.obits.get(ov)!;
      if (!o.ext) continue;
      const kids = naturalChildren(o);
      if (!kids.length) continue;
      const hit = kids.find((c) => fits(c, G.members));
      if (hit) {
        rows.push(obitRow(ctx, rel, o, [hit], { evidence: "direct", stage: "fan" }));
        up.push(`${V.name}'s own notice (${ov}) names ${hit.relationText} ${hit.fullName}`);
      } else {
        rows.push(obitRow(ctx, rel, o, kids.slice(0, 6), { evidence: "negative", verdict: "contradicts", stage: "fan" }));
        against.push(`${V.name}'s own notice (${ov}) names children ${listNames(kids)} but not ${G.name}`);
      }
    }
    // 2. The child's own notice.
    for (const og of G.ownObits) {
      const o = ctx.obits.get(og)!;
      if (!o.ext) continue;
      const ps = naturalParents(o).filter((p) => !V.sex || !p.sex || p.sex === V.sex);
      if (!ps.length) continue;
      const hit = ps.find((p) => ctx.personOf(p.idx) === V.id || fits(p, V.members));
      if (hit) {
        rows.push(obitRow(ctx, rel, o, [hit], { evidence: "direct", stage: "fan" }));
        up.push(`${G.name}'s own notice (${og}) names ${hit.relationText} ${hit.fullName}`);
      } else if (V.sex) {
        rows.push(obitRow(ctx, rel, o, ps, { evidence: "direct", verdict: "contradicts", stage: "fan" }));
        against.push(`${G.name}'s own notice (${og}) names ${ps.map((p) => `${p.relationText} ${p.fullName}`).join(", ")} instead`);
      }
    }
    // 3. Siblings' notices.
    for (const s of siblingsOf.get(G.id) ?? []) {
      const S = people.get(s)!;
      for (const os of S.ownObits) {
        const o = ctx.obits.get(os)!;
        if (!o.ext) continue;
        const ps = naturalParents(o).filter((p) => !V.sex || !p.sex || p.sex === V.sex);
        if (!ps.length) continue;
        const hit = ps.find((p) => ctx.personOf(p.idx) === V.id || fits(p, V.members));
        if (hit) {
          rows.push(obitRow(ctx, rel, o, [hit], { evidence: "indirect", stage: "fan" }));
          sibUp.push(`the notice of ${G.name}'s sibling ${S.name} (${os}) names ${hit.relationText} ${hit.fullName}`);
        } else if (V.sex) {
          rows.push(obitRow(ctx, rel, o, ps, { evidence: "indirect", verdict: "contradicts", stage: "fan" }));
          sibAgainst.push(`the notice of ${G.name}'s sibling ${S.name} (${os}) names ${ps.map((p) => `${p.relationText} ${p.fullName}`).join(", ")}`);
        }
      }
    }
    const basis = `${G.name} was placed under ${V.name} by surname alone (${via.obit}: ${via.why})`;
    let outcome: FanResult["outcome"] = "none";
    let argument: string | null = null;
    if ((up.length || sibUp.length) && (against.length || sibAgainst.length)) {
      outcome = "conflict";
      argument = `${basis}. For: ${[...up, ...sibUp].join("; ")}. Against: ${[...against, ...sibAgainst].join("; ")}.`;
    } else if (up.length) {
      outcome = "upgraded";
      argument = `${basis}; FAN check: ${up.join("; ")}, which states the relationship directly.`;
    } else if (against.length) {
      outcome = "disproven";
      argument = `${basis}. FAN check: ${against.join("; ")}. The expected statement is absent or contradicted, so the surname grouping is rejected.`;
    } else if (sibUp.length) {
      outcome = "corroborated";
      argument = `${basis}; FAN check: ${sibUp.join("; ")}. An independent notice in the family corroborates the parent.`;
    } else if (sibAgainst.length) {
      outcome = "conflict";
      argument = `${basis}. Against: ${sibAgainst.join("; ")} (possibly a half-sibling).`;
    }
    out.push({ rel_id: rel, edge: e, outcome, argument, rows, relation });
  }
  return out;
}


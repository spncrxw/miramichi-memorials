// Relationship edges: derived per obituary between nodes, mapped onto people,
// combined across obituaries, extended by inference, and checked.
import type { Clusters } from "./clusters";
import type { Obit, PNode } from "./model";
import { fold, looseMatch } from "./names";
import { INVERSE, VIA_EDGES, compose, relIn, type EdgeType, type Relation } from "./relations";
import { viaTied } from "./text";

/**
 * What a notice's support for an edge rests on. Direct: the notice states that
 * relation between those two people (incl. the spouse_ref and in-law
 * conventions). Indirect: the resolver inferred it (shared parents, surname
 * grouping, the only spouse as the other parent, …).
 */
export type Basis =
  | "stated" // "son John" — the subject and a relative
  | "couple" // spouse_ref: "son John (Mary)"
  | "in-law" // parent-in-law of the subject's only spouse; via_ref in-law chains
  | "via" // via_ref descent tied to the parent in the text ("Amy and Ben (children of John)")
  | "via-surname" // via_ref descent from a shared surname only
  | "in-law-ambiguous" // parent-in-law when several spouses are named
  | "only-child-in-law" // child-in-law without spouse_ref, one child named
  | "only-spouse-parent" // the subject's only spouse as the children's other parent
  | "parents-of-siblings" // the subject's parents as the listed siblings' parents
  | "co-siblings" // two siblings of the subject are siblings of each other
  | "child-spouse-parent" // a child's spouse as their children's parent
  | "shared-parent" // inferred across notices: children of one parent are siblings
  | "co-children" // two children named together in one notice are siblings
  | "fan"; // within-archive FAN pass (evidence.ts)

export const DIRECT_BASIS = new Set<Basis>(["stated", "couple", "in-law", "via"]);
/**
 * Indirect, but strong and well correlated: siblings or children named together
 * in one notice, and the subject's stated parents as the parents of the full
 * siblings listed with them. Probable from one notice, proven from two
 * (evidence.ts ruleLevel). Surname grouping, the only spouse and a child's
 * spouse stay weak.
 */
export const STRONG_BASIS = new Set<Basis>(["co-siblings", "co-children", "parents-of-siblings"]);

export interface NodeEdge {
  a: number; // node idx; for 'parent', a is the parent
  b: number;
  type: EdgeType;
  qualifier: string | null;
  conf: number;
  obit: string;
  why: string;
  basis: Basis;
}

/** One notice's support for an edge (the best one per notice). */
export interface Support {
  obit: string;
  conf: number;
  basis: Basis;
  a: number; // the nodes whose mention carries it (quote source)
  b: number;
  why: string;
}

export interface Edge {
  a: string; // person id; for 'parent', a is the parent; symmetric: a < b
  b: string;
  type: EdgeType;
  qualifier: string | null;
  confidence: number;
  evidence: string[];
  why: string[];
  inferred: boolean;
  support: Support[];
}

const SPOUSE_REL = new Set(["spouse", "partner", "former_spouse"]);

function spouseQualifier(n: PNode): string | null {
  return n.relation === "partner" ? "partner" : n.relation === "former_spouse" ? "former" : null;
}

/** Every edge one obituary supports, between its nodes. */
export function obituaryEdges(o: Obit): NodeEdge[] {
  const out: NodeEdge[] = [];
  const S = o.subject;
  const id = o.row.id;
  const e = (a: PNode, b: PNode, type: EdgeType, qualifier: string | null, conf: number, why: string, basis: Basis) => {
    if (a !== b) out.push({ a: a.idx, b: b.idx, type, qualifier, conf, obit: id, why, basis });
  };
  const spouses = o.relatives.filter((r) => SPOUSE_REL.has(r.relation));
  const current = spouses.filter((r) => r.relation === "spouse");
  const children = o.relatives.filter((r) => r.relation === "child");
  const parents = o.relatives.filter((r) => r.relation === "parent" && (!r.qualifier || r.qualifier === "adoptive"));
  const siblings = o.relatives.filter((r) => r.relation === "sibling");
  const hasStepChildren = children.some((c) => c.qualifier === "step");

  for (const m of o.relatives) {
    const q = m.qualifier;
    switch (m.relation) {
      case "spouse":
      case "partner":
      case "former_spouse":
        e(S, m, "spouse", spouseQualifier(m), m.relation === "spouse" ? 0.95 : 0.9, `${m.relationText} of the subject`, "stated");
        break;
      case "parent":
        e(m, S, "parent", q, 0.95, `${m.relationText} of the subject`, "stated");
        break;
      case "child":
        e(S, m, "parent", q, 0.95, `${m.relationText} of the subject`, "stated");
        break;
      case "sibling":
        e(S, m, "sibling", q === "half" || q === "step" ? q : null, 0.95, `${m.relationText} of the subject`, "stated");
        break;
      case "parent_in_law": {
        if (m.viaRef) break;
        const sp = current.length === 1 ? current[0] : spouses.length === 1 ? spouses[0] : null;
        const only = current.length + spouses.length === 2;
        if (sp) e(m, sp, "parent", null, only ? 0.85 : 0.7, `parent-in-law of the subject; ${sp.fullName} is the only spouse named`, only ? "in-law" : "in-law-ambiguous");
        break;
      }
      case "child_in_law": {
        if (m.spouseRef || m.viaRef) break;
        if (children.length === 1) e(children[0], m, "spouse", null, 0.7, "child-in-law; only one child named", "only-child-in-law");
        break;
      }
    }
    // spouse_ref: the two relatives are a couple.
    if (m.spouseRef) {
      const p = o.byRef.get(m.spouseRef);
      if (p && p.idx > m.idx) {
        const qual = m.relation === "former_spouse" || p.relation === "former_spouse" ? "former" : null;
        e(m, p, "spouse", qual, 0.9, `named as a couple (${m.relationText} / ${p.relationText})`, "couple");
      } else if (p && p.spouseRef !== m.ref) {
        e(m, p, "spouse", null, 0.9, `named as a couple (${m.relationText} / ${p.relationText})`, "couple");
      }
    }
    // via_ref: the intermediate relative.
    if (m.viaRef) {
      const v = o.byRef.get(m.viaRef);
      const rule = v ? VIA_EDGES[`${v.relation}>${m.relation}`] : undefined;
      if (v && rule) {
        const why = `${m.relationText} through ${v.fullName} (${v.relationText})`;
        const basis: Basis = rule.descent ? (viaTied(o, m, v) ? "via" : "via-surname") : "in-law";
        if (rule.dir === "VM") e(v, m, rule.type, null, rule.conf, why, basis);
        else if (rule.dir === "MV") e(m, v, rule.type, null, rule.conf, why, basis);
        else e(m, v, rule.type, null, rule.conf, why, basis);
        // The intermediate child's spouse is likely the grandchild's other parent.
        if (rule.type === "parent" && rule.dir === "VM" && v.relation === "child" && v.spouseRef) {
          const vs = o.byRef.get(v.spouseRef);
          if (vs && vs.relation === "child_in_law" && !vs.deceased) e(vs, m, "parent", null, 0.65, `${why}; ${vs.fullName} is that child's spouse`, "child-spouse-parent");
        }
      }
    }
  }

  // The subject's (only) spouse is probably the other parent of the children.
  if (spouses.length === 1) {
    const sp = spouses[0];
    const conf = sp.relation === "spouse" ? (hasStepChildren ? 0.6 : 0.7) : 0.55;
    for (const c of children)
      if (!c.qualifier || c.qualifier === "adoptive") e(sp, c, "parent", null, conf, `child of the subject; ${sp.fullName} is the only spouse named`, "only-spouse-parent");
  }
  // The subject's parents are probably also the parents of the listed siblings.
  for (const p of parents)
    for (const s of siblings) if (!s.qualifier) e(p, s, "parent", null, 0.8, "sibling of the subject; parents named", "parents-of-siblings");
  // Siblings of the subject are siblings of each other.
  const full = siblings.filter((s) => !s.qualifier);
  for (let i = 0; i < full.length; i++)
    for (let j = i + 1; j < full.length; j++) e(full[i], full[j], "sibling", null, 0.85, "both siblings of the subject", "co-siblings");
  return out;
}

export interface Integrity {
  selfEdges: number;
  sameByContext: number; // sibling/parent edges between two records of one person (see sameByContext)
  sameByContextPeople: number;
  contradictions: number;
  cycleEdges: number;
  extraParents: number;
  belowThreshold: number;
}

const key = (a: string, b: string, t: string) => `${a}|${b}|${t}`;

/** Noisy-OR combination of independent support. */
const noisyOr = (cs: number[]) => 1 - cs.reduce((p, c) => p * (1 - c), 1);

export function combineEdges(
  nodeEdges: NodeEdge[],
  personOf: (n: number) => string,
  memb: (n: number) => number,
  integ: Integrity,
): Map<string, Edge> {
  // Per edge key: best confidence from each obituary, qualifier votes.
  const acc = new Map<string, { a: string; b: string; type: EdgeType; perObit: Map<string, number>; sup: Map<string, Support>; quals: Map<string, number>; why: Set<string> }>();
  for (const ne of nodeEdges) {
    let a = personOf(ne.a), b = personOf(ne.b);
    if (a === b) {
      integ.selfEdges++;
      continue;
    }
    if (ne.type !== "parent" && a > b) [a, b] = [b, a];
    const c = ne.conf * memb(ne.a) * memb(ne.b);
    const k = key(a, b, ne.type);
    let x = acc.get(k);
    if (!x) acc.set(k, (x = { a, b, type: ne.type, perObit: new Map(), sup: new Map(), quals: new Map(), why: new Set() }));
    x.perObit.set(ne.obit, Math.max(x.perObit.get(ne.obit) ?? 0, c));
    // One support per notice: a direct statement beats an inference, then the stronger.
    const prev = x.sup.get(ne.obit);
    const d = DIRECT_BASIS.has(ne.basis), pd = prev ? DIRECT_BASIS.has(prev.basis) : false;
    if (!prev || (d && !pd) || (d === pd && c > prev.conf))
      x.sup.set(ne.obit, { obit: ne.obit, conf: c, basis: ne.basis, a: ne.a, b: ne.b, why: ne.why });
    const q = ne.qualifier ?? "";
    x.quals.set(q, (x.quals.get(q) ?? 0) + c);
    if (x.why.size < 6) x.why.add(`${ne.obit}: ${ne.why}`);
  }
  const edges = new Map<string, Edge>();
  for (const [k, x] of acc) {
    // An explicit qualifier wins over silence (notices often omit "half"/"former").
    const explicit = [...x.quals].filter(([q]) => q).sort((p, q) => q[1] - p[1]);
    const PRIORITY = ["former", "step", "half", "adoptive", "foster", "partner"];
    explicit.sort((p, q) => PRIORITY.indexOf(p[0]) - PRIORITY.indexOf(q[0]) || q[1] - p[1]);
    edges.set(k, {
      a: x.a,
      b: x.b,
      type: x.type,
      qualifier: explicit[0]?.[0] ?? null,
      confidence: noisyOr([...x.perObit.values()]),
      evidence: [...x.perObit.keys()].sort(),
      why: [...x.why],
      inferred: false,
      support: [...x.sup.values()].sort((p, q) => (p.obit < q.obit ? -1 : 1)),
    });
  }
  return edges;
}

/** Children of the same parent(s) are siblings. */
export function inferSiblings(edges: Map<string, Edge>) {
  const childrenOf = new Map<string, Edge[]>();
  const parentsOf = new Map<string, Edge[]>();
  for (const e of edges.values()) {
    if (e.type !== "parent" || e.qualifier === "step" || e.qualifier === "foster" || e.confidence < 0.5) continue;
    (childrenOf.get(e.a) ?? childrenOf.set(e.a, []).get(e.a)!).push(e);
    (parentsOf.get(e.b) ?? parentsOf.set(e.b, []).get(e.b)!).push(e);
  }
  const support = new Map<string, { a: string; b: string; cs: number[]; ev: Set<string>; via: string[]; sup: Map<string, Support> }>();
  // The best support of a parent edge, as indirect evidence that its child shares that parent.
  const best = (e: Edge) => e.support.reduce((p, q) => (DIRECT_BASIS.has(q.basis) && !DIRECT_BASIS.has(p.basis)) || q.conf > p.conf ? q : p);
  for (const [parent, kids] of childrenOf) {
    if (kids.length < 2 || kids.length > 40) continue;
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        let a = kids[i].b, b = kids[j].b;
        if (a === b) continue;
        if (a > b) [a, b] = [b, a];
        const k = key(a, b, "sibling");
        let s = support.get(k);
        if (!s) support.set(k, (s = { a, b, cs: [], ev: new Set(), via: [], sup: new Map() }));
        s.cs.push(kids[i].confidence * kids[j].confidence * 0.95);
        for (const o of [...kids[i].evidence, ...kids[j].evidence]) s.ev.add(o);
        s.via.push(parent);
        // Two children named together in one notice as that parent's children.
        for (const si of kids[i].support) {
          if (!DIRECT_BASIS.has(si.basis)) continue;
          const sj = kids[j].support.find((x) => x.obit === si.obit && DIRECT_BASIS.has(x.basis));
          if (sj) s.sup.set(si.obit, { obit: si.obit, conf: Math.min(si.conf, sj.conf), basis: "co-children", a: si.b, b: sj.b, why: `both named as children of ${parent} in ${si.obit}` });
        }
        for (const pe of [kids[i], kids[j]]) {
          if (!pe.support.length) continue;
          const b0 = best(pe);
          if (!s.sup.has(b0.obit)) s.sup.set(b0.obit, { ...b0, basis: "shared-parent", why: `shares parent ${parent}: ${b0.why}` });
        }
      }
    }
  }
  for (const [k, s] of support) {
    const inferred = noisyOr(s.cs);
    // Half siblings: one shared parent, and each has a different confident other parent.
    let qualifier: string | null = null;
    if (s.via.length === 1) {
      const otherA = (parentsOf.get(s.a) ?? []).filter((e) => e.a !== s.via[0] && e.confidence >= 0.85).map((e) => e.a);
      const otherB = (parentsOf.get(s.b) ?? []).filter((e) => e.a !== s.via[0] && e.confidence >= 0.85).map((e) => e.a);
      if (otherA.length && otherB.length && !otherA.some((x) => otherB.includes(x))) qualifier = "half";
    }
    const existing = edges.get(k);
    if (existing) {
      existing.confidence = noisyOr([existing.confidence, inferred]);
      for (const o of s.ev) if (!existing.evidence.includes(o)) existing.evidence.push(o);
      existing.evidence.sort();
      for (const sp of s.sup.values()) {
        const at = existing.support.findIndex((x) => x.obit === sp.obit);
        if (at === -1) existing.support.push(sp);
        else if (sp.basis === "co-children" && !DIRECT_BASIS.has(existing.support[at].basis) && !STRONG_BASIS.has(existing.support[at].basis)) existing.support[at] = sp;
      }
      existing.support.sort((p, q) => (p.obit < q.obit ? -1 : 1));
      if (!existing.qualifier && qualifier) existing.qualifier = qualifier;
      continue;
    }
    edges.set(k, {
      a: s.a,
      b: s.b,
      type: "sibling",
      qualifier,
      confidence: inferred,
      evidence: [...s.ev].sort(),
      why: [`inferred: share parent(s) ${s.via.join(", ")}`],
      inferred: true,
      support: [...s.sup.values()].sort((p, q) => (p.obit < q.obit ? -1 : 1)),
    });
  }
}

export interface Dropped {
  edge: Edge;
  reason: "contradiction" | "extra-parent" | "cycle" | "below-threshold" | "same-person";
  over: Edge[]; // the edges kept instead
}

/**
 * Remove contradictions, parent cycles, extra parents and weak edges.
 * `rank` orders competing edges before confidence does (a judged or researched
 * proof level outranks the model's score). Returns what was dropped and why.
 */
export function enforceIntegrity(edges: Map<string, Edge>, integ: Integrity, rank: (e: Edge) => number = () => 0): Dropped[] {
  const dropped: Dropped[] = [];
  const order = (x: Edge, y: Edge) => rank(y) - rank(x) || y.confidence - x.confidence;
  // Contradictory types for the same pair: keep the strongest.
  const byPair = new Map<string, Edge[]>();
  for (const e of edges.values()) {
    const pk = e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`;
    (byPair.get(pk) ?? byPair.set(pk, []).get(pk)!).push(e);
  }
  for (const list of byPair.values()) {
    if (list.length < 2) continue;
    list.sort(order);
    for (const e of list.slice(1)) {
      edges.delete(key(e.a, e.b, e.type));
      integ.contradictions++;
      dropped.push({ edge: e, reason: "contradiction", over: [list[0]] });
    }
  }
  // More than two natural parents: keep the two strongest.
  const parentsOf = new Map<string, Edge[]>();
  for (const e of edges.values())
    if (e.type === "parent" && (!e.qualifier || e.qualifier === "adoptive"))
      (parentsOf.get(e.b) ?? parentsOf.set(e.b, []).get(e.b)!).push(e);
  for (const list of parentsOf.values()) {
    if (list.length <= 2) continue;
    list.sort(order);
    for (const e of list.slice(2)) {
      edges.delete(key(e.a, e.b, e.type));
      integ.extraParents++;
      dropped.push({ edge: e, reason: "extra-parent", over: list.slice(0, 2) });
    }
  }
  // Parent cycles: drop the weakest edge of each cycle until none remain.
  for (;;) {
    const cyc = findParentCycle(edges);
    if (!cyc) break;
    cyc.sort((x, y) => -order(x, y));
    edges.delete(key(cyc[0].a, cyc[0].b, "parent"));
    integ.cycleEdges++;
    dropped.push({ edge: cyc[0], reason: "cycle", over: cyc.slice(1) });
  }
  for (const [k, e] of edges) {
    if (e.confidence < 0.5) {
      edges.delete(k);
      integ.belowThreshold++;
      dropped.push({ edge: e, reason: "below-threshold", over: [] });
    }
  }
  return dropped;
}

function findParentCycle(edges: Map<string, Edge>): Edge[] | null {
  const out = new Map<string, Edge[]>();
  for (const e of edges.values()) if (e.type === "parent") (out.get(e.a) ?? out.set(e.a, []).get(e.a)!).push(e);
  const state = new Map<string, number>(); // 1 = on stack, 2 = done
  const stack: Edge[] = [];
  let found: Edge[] | null = null;
  const visit = (start: string) => {
    // Iterative DFS.
    const work: { node: string; i: number }[] = [{ node: start, i: 0 }];
    state.set(start, 1);
    while (work.length && !found) {
      const top = work[work.length - 1];
      const nexts = out.get(top.node) ?? [];
      if (top.i >= nexts.length) {
        state.set(top.node, 2);
        work.pop();
        stack.pop();
        continue;
      }
      const e = nexts[top.i++];
      const s = state.get(e.b);
      if (s === 1) {
        const from = stack.findIndex((x) => x.a === e.b);
        found = [...stack.slice(from === -1 ? 0 : from), e];
        return;
      }
      if (!s) {
        state.set(e.b, 1);
        stack.push(e);
        work.push({ node: e.b, i: 0 });
      }
    }
  };
  for (const n of [...out.keys()].sort()) {
    if (state.get(n)) continue;
    stack.length = 0;
    visit(n);
    if (found) return found;
  }
  return null;
}

export function status(c: number): "confirmed" | "possible" {
  return c >= 0.85 ? "confirmed" : "possible";
}

// ---------------------------------------------------------------------------
// One person under two records: no sibling or parent edge between them.

const CONTEXT_REL = new Set<Relation>(["sibling", "child", "parent"]);
const namesOf = (n: PNode) => [...n.givenToks, ...n.nicknames.map(fold)];

/** m's first name or a nickname is the same as, or a variant of, one of n's names; surnames meet. */
export function namesFit(m: PNode, n: PNode): boolean {
  if (!m.givenToks.length || !n.givenToks.length) return false;
  if (m.sKeys.length && n.sKeys.length && !m.sKeys.some((k) => n.sKeys.includes(k))) return false;
  const mine = [m.givenToks[0], ...m.nicknames.map(fold)];
  return mine.some((a) => namesOf(n).some((b) => looseMatch(a, b)));
}

/**
 * Pairs of people ("a|b", a < b) that the family context identifies as one
 * person whose records were not merged: m is named as a sibling (child,
 * parent) of O's subject S; X's own notice names S in the inverse relation
 * but X is not named in O; m's name is X's or a variant of it; sex and dates
 * agree; the two never appear in one notice; the notices do not name
 * different parents; X's notice names no one else who fits m; and only one
 * such X exists. `blocked(m, c)` vetoes a pair (an adjudicated "different").
 * Typically Glenwood Mills and "brother Glen Mills" in his sister's notice.
 */
export function sameByContext(
  obits: Map<string, Obit>,
  personOf: (i: number) => string,
  cl: Clusters,
  blocked: (m: number, c: number) => boolean,
): Set<string> {
  const obitsOf = new Map<string, Set<string>>();
  const hasSubject = new Set<string>();
  // "<person of y>|<y.relation>" -> subjects of notices naming that person so
  const namedBy = new Map<string, { C: PNode; y: PNode }[]>();
  for (const o of obits.values()) {
    for (const n of [o.subject, ...o.relatives]) {
      const p = personOf(n.idx);
      (obitsOf.get(p) ?? obitsOf.set(p, new Set()).get(p)!).add(o.row.id);
      if (n.isSubject) hasSubject.add(p);
      else if (CONTEXT_REL.has(n.relation)) {
        const k = `${p}|${n.relation}`;
        (namedBy.get(k) ?? namedBy.set(k, []).get(k)!).push({ C: o.subject, y: n });
      }
    }
  }
  const parentsOf = (o: Obit) => o.relatives.filter((r) => r.relation === "parent" && !r.qualifier && r.givenToks.length);
  const out = new Set<string>();
  for (const O of obits.values()) {
    const S = personOf(O.subject.idx);
    for (const m of O.relatives) {
      if (!CONTEXT_REL.has(m.relation) || !m.givenToks.length) continue;
      const M = personOf(m.idx);
      if (hasSubject.has(M)) continue;
      const found = new Set<string>();
      for (const { C, y } of namedBy.get(`${S}|${INVERSE[m.relation]}`) ?? []) {
        const X = personOf(C.idx);
        if (X === M || X === S || found.has(X)) continue;
        const ox = obitsOf.get(X)!, om = obitsOf.get(M)!;
        if (ox.has(O.row.id) || [...om].some((id) => ox.has(id))) continue;
        if (!namesFit(m, C) || cl.conflict(m.idx, C.idx) || blocked(m.idx, C.idx)) continue;
        const OC = obits.get(C.obit)!;
        // Different parents named: different people.
        if (m.relation === "sibling") {
          const differ = (["M", "F"] as const).some((sex) => {
            const a = parentsOf(O).filter((r) => r.sex === sex), b = parentsOf(OC).filter((r) => r.sex === sex);
            return a.length === 1 && b.length === 1 && personOf(a[0].idx) !== personOf(b[0].idx) && !namesOf(a[0]).some((x) => namesOf(b[0]).some((z) => looseMatch(x, z)));
          });
          if (differ) continue;
        }
        // If m is not X, m is (y.relation ∘ m.relation) of X: does X's notice name such a person who fits?
        const alt = compose(y.relation, m.relation).filter((r) => r !== "self");
        if (OC.relatives.some((z) => z !== y && relIn(z.relation, alt) && (!m.sex || !z.sex || m.sex === z.sex) && namesFit(m, z))) continue;
        found.add(X);
      }
      if (found.size !== 1) continue;
      const X = [...found][0];
      out.add(M < X ? `${M}|${X}` : `${X}|${M}`);
    }
  }
  return out;
}

/** Drop sibling and parent edges between the pairs sameByContext found. */
export function dropSameByContext(edges: Map<string, Edge>, pairs: Set<string>, integ: Integrity): Dropped[] {
  const people = new Set<string>();
  const dropped: Dropped[] = [];
  for (const [k, e] of edges) {
    if (e.type === "spouse") continue;
    if (!pairs.has(e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`)) continue;
    edges.delete(k);
    integ.sameByContext++;
    people.add(e.a).add(e.b);
    dropped.push({ edge: e, reason: "same-person", over: [] });
  }
  integ.sameByContextPeople = people.size;
  return dropped;
}

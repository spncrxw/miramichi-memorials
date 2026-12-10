// Candidate merges and their scores. Every score is a sum of log-odds terms,
// turned into a probability with a sigmoid; each term is recorded as evidence
// for or against so humans and adjudicating agents can see why.
import type { Clusters } from "./clusters";
import type { Obit, PNode } from "./model";
import { nameKeys } from "./model";
import { fold, givenKeys, isMiramichiArea, looseKeys, looseMatch, placeKey, surnameKey, tokenMatch } from "./names";
import { INVERSE, base, compose, relIn, type Relation } from "./relations";
import { hash32, round2, sigmoid } from "./util";

export type CandidateKind = "duplicate-subject" | "mention-subject" | "mention-mention" | "couple";

export interface Candidate {
  id: string;
  kind: CandidateKind;
  a: number;
  b: number;
  extra: [number, number][]; // further node pairs merged together with (a, b) (couples)
  logit: number;
  p: number;
  supported: boolean; // has evidence beyond the name
  for: string[];
  against: string[];
  material: boolean;
  relax?: number[]; // nodes whose survivor/predeceased bound is dropped if merged
  deferred?: boolean; // waits for the other obituary's extraction before queueing
}

export function candidateId(nodes: PNode[], a: number, b: number): string {
  const [x, y] = [nodes[a].key, nodes[b].key].sort();
  return "m_" + hash32(`${x}|${y}`, 12);
}

interface Terms {
  logit: number;
  for: string[];
  against: string[];
  support: boolean;
  loose?: boolean; // names agree only loosely (a variant, or a surname taken from context): needs the context to agree
}

function add(t: Terms, v: number, why: string, support = false) {
  if (v === 0) return;
  t.logit += v;
  (v > 0 ? t.for : t.against).push(`${why} (${v > 0 ? "+" : ""}${round2(v)})`);
  if (support && v > 0) t.support = true;
}

function newTerms(prior: number, why: string): Terms {
  const t: Terms = { logit: 0, for: [], against: [], support: false };
  add(t, prior, why);
  return t;
}

const FIRST_W: Record<number, number> = { 3: 2.0, 2: 1.6, 1.5: 1.0, 1: 0.3 };

/**
 * Name agreement between two nodes. Adds terms; returns a reject reason or null.
 * softGiven: tolerate different given names when maiden names agree (a parent
 * or spouse named "Laura" in one notice and "Loretta" in another). Never for
 * siblings, who share a maiden name by definition.
 * loose: also accept a first name (or a middle name or nickname) that is only
 * a loose variant of the other's (Glenn / Glenwood, Reta / Rita, Isabella /
 * Isabelle; see looseMatch), and flag t.loose so the caller can demand that
 * the relational context agree.
 */
export function nameTerms(a: PNode, b: PNode, t: Terms, softGiven = false, loose = false): string | null {
  const A = a.givenToks, B = b.givenToks;
  const an = a.nicknames.map(fold), bn = b.nicknames.map(fold);
  if (!A.length || !B.length) return "missing given name";
  const t0 = tokenMatch(A[0], B[0]);
  let firstAligned = false;
  if (t0 > 0) {
    add(t, FIRST_W[t0], t0 === 3 ? `first name ${A[0]}` : `first name ${A[0]} ~ ${B[0]}`);
    firstAligned = true;
  } else {
    const mid = Math.max(...B.slice(1).map((x) => tokenMatch(A[0], x)), ...A.slice(1).map((x) => tokenMatch(x, B[0])), 0);
    const nick = Math.max(
      ...an.map((n) => Math.max(...B.map((x) => tokenMatch(n, x)), ...bn.map((x) => tokenMatch(n, x)), 0)),
      ...bn.map((n) => Math.max(...A.map((x) => tokenMatch(n, x)), 0)),
      0,
    );
    const sameMaiden = !!(a.maiden && b.maiden && surnameKey(a.maiden) === surnameKey(b.maiden));
    if (mid >= 2) add(t, mid === 3 ? 1.2 : 1.0, "goes by a middle name of the other");
    else if (nick >= 2) add(t, 1.4, "nickname matches a name");
    else if (loose && looseMatch(A[0], B[0])) {
      add(t, FIRST_W[1], `first name ${A[0]} ~ ${B[0]} (variant)`);
      t.loose = true;
      firstAligned = true;
    } else if (
      loose &&
      (B.slice(1).some((x) => looseMatch(A[0], x)) ||
        A.slice(1).some((x) => looseMatch(x, B[0])) ||
        bn.some((n) => [...A, ...an].some((x) => looseMatch(x, n))) ||
        an.some((n) => B.some((x) => looseMatch(n, x))))
    ) {
      // Isabella / Alice Isabelle, Dorance / Edward Dorrance, Ricky / Ronald "Rickey".
      add(t, 0.6, "a variant of a middle name or nickname of the other");
      t.loose = true;
    } else if (softGiven && sameMaiden) add(t, -2.5, `given names differ (${A.join(" ")} / ${B.join(" ")}) but maiden names agree`);
    else return `given names differ (${A.join(" ")} / ${B.join(" ")})`;
  }
  if (firstAligned && A.length > 1 && B.length > 1) {
    const m = tokenMatch(A[1], B[1]);
    if (m >= 2) add(t, 1.0, `middle name ${A[1]}`, true);
    else if (m === 1) add(t, 0.4, `middle initial ${A[1][0]}`);
    else if (!B.slice(2).some((x) => tokenMatch(A[1], x) > 0) && !A.slice(2).some((x) => tokenMatch(x, B[1]) > 0))
      add(t, -1.5, `middle names differ (${A[1]} / ${B[1]})`);
  }
  if (an.some((n) => bn.includes(n))) add(t, 0.8, "same nickname", true);
  // Surnames
  if (a.sKeys.length && b.sKeys.length) {
    const sa = a.sKeys[0], sb = b.sKeys[0];
    const ma = a.maiden ? a.sKeys[a.sKeys.length - 1] : null, mb = b.maiden ? b.sKeys[b.sKeys.length - 1] : null;
    const common = a.sKeys.filter((k) => b.sKeys.includes(k));
    if (!common.length) return `surnames differ (${a.surname ?? ""}/${a.maiden ?? ""} vs ${b.surname ?? ""}/${b.maiden ?? ""})`;
    if (a.surname && b.surname && sa === sb) add(t, 1.5, `surname ${b.surname}`);
    else add(t, 1.1, "surname matches a maiden name");
    if (ma && mb && a.surname !== a.maiden && b.surname !== b.maiden) {
      if (ma === mb) add(t, 1.0, `maiden name ${b.maiden}`, true);
      else add(t, -2.5, `maiden names differ (${a.maiden} / ${b.maiden})`);
    }
  } else {
    add(t, -0.3, "surname not given on one side");
  }
  return null;
}

/** Plausible birth-year offset of a relative of a person, in years: [min, max]. */
const AGE_GAP: Partial<Record<Relation, [number, number]>> = {
  parent: [-65, -13],
  child: [13, 65],
  grandparent: [-110, -28],
  grandchild: [28, 110],
  great_grandparent: [-130, -45],
  great_grandchild: [45, 130],
  sibling: [-28, 28],
  spouse: [-35, 35],
  partner: [-35, 35],
  former_spouse: [-35, 35],
  sibling_in_law: [-40, 40],
  child_in_law: [0, 70],
  parent_in_law: [-70, 0],
  aunt_uncle: [-70, 10],
  niece_nephew: [-10, 70],
  cousin: [-45, 45],
};

/** Is someone born in `cand` plausible as `rel` of someone born in `ref`? */
function ageCheck(rel: Relation, ref: [number, number] | null, cand: [number, number] | null): boolean | null {
  const gap = AGE_GAP[rel];
  if (!gap || !ref || !cand) return null;
  const lo = cand[0] - ref[1], hi = cand[1] - ref[0];
  return hi >= gap[0] && lo <= gap[1];
}

function placeTerms(a: string | null, b: string | null, t: Terms) {
  if (!a || !b) return;
  const ka = placeKey(a), kb = placeKey(b);
  const ma = isMiramichiArea(a), mb = isMiramichiArea(b);
  if (ka === kb) add(t, ma ? 0.3 : 1.0, `both of ${b}`, !ma);
  else if (ma && mb) add(t, 0.15, "both in the Miramichi area");
  else if (!ma && !mb) add(t, -0.5, `places differ (${a} / ${b})`);
}

/** How strongly two relatives' names agree for corroboration: 2 strong, 1 weak, 0 no. */
function corrobMatch(x: PNode, y: PNode, maidenOk = false): number {
  const X = x.givenToks, Y = y.givenToks;
  if (!X.length || !Y.length) return 0;
  const nx = x.nicknames.map(fold), ny = y.nicknames.map(fold);
  const g =
    tokenMatch(X[0], Y[0]) >= 2 ||
    nx.some((n) => tokenMatch(n, Y[0]) >= 2) ||
    ny.some((n) => tokenMatch(n, X[0]) >= 2);
  if (!g) {
    // Same maiden name and surname: the notices disagree on the given name (Laura / Loretta).
    if (maidenOk && x.maiden && y.maiden && surnameKey(x.maiden) === surnameKey(y.maiden) && x.sKeys.some((k) => y.sKeys.includes(k))) return 1;
    return 0;
  }
  if (x.sKeys.length && y.sKeys.length) return x.sKeys.some((k) => y.sKeys.includes(k)) ? 2 : 0;
  return 1;
}

interface Corroboration {
  reciprocal: boolean; // OC names O's subject in the inverse relation
  parents: number; // parents named in both notices (strong name match)
  contradicted: boolean; // a parent named differently (not even a variant)
  explained: boolean; // C's notice names someone else who fits m's name better: m is not C
}

/**
 * Corroboration for "mention m of obituary O is the subject of obituary OC":
 * people named around m in O should reappear, in the implied relation, in OC.
 */
function corroboration(m: PNode, O: Obit, OC: Obit, t: Terms): Corroboration {
  if (!OC.relatives.length) return { reciprocal: false, parents: 0, contradicted: false, explained: false };
  const inv = INVERSE[m.relation];
  const xs: PNode[] = [O.subject, ...O.relatives.filter((r) => r.idx !== m.idx)];
  const used = new Set<number>();
  let others = 0;
  let reciprocal = false;
  let recipRel: Relation | null = null;
  let recipY: PNode | null = null;
  let parents = 0;
  let contradicted = false;
  let explained = false;
  for (const x of xs) {
    const expected = compose(inv, x.relation).filter((r) => r !== "self");
    if (!expected.length) continue;
    let best = 0;
    let bestY: PNode | null = null;
    for (const y of OC.relatives) {
      if (used.has(y.idx) || !relIn(y.relation, expected)) continue;
      const s = corrobMatch(x, y);
      if (s > best) {
        best = s;
        bestY = y;
      }
    }
    if (!bestY) continue;
    used.add(bestY.idx);
    if (best === 2 && bestY.relation === "parent") parents++;
    if (x === O.subject) {
      reciprocal = true;
      recipRel = bestY.relation;
      recipY = bestY;
      add(t, best === 2 ? 3.0 : 2.0, `reciprocal: ${OC.row.id} names ${bestY.fullName} as ${bestY.relationText}`, true);
    } else if (others < 3) {
      others++;
      add(t, best === 2 ? 1.2 : 0.5, `shared relative: ${x.fullName} (${x.relationText}) ~ ${bestY.fullName} (${bestY.relationText})`, true);
    }
  }
  if (!reciprocal && OC.relatives.length >= 3 && ["spouse", "parent", "child", "sibling"].includes(m.relation))
    add(t, -0.8, `${OC.row.id} names ${OC.relatives.length} relatives but not ${O.subject.fullName}`);
  // Contradictions: the candidate's parents (or spouse) named differently.
  for (const sex of ["M", "F"] as const) {
    const exp = xs.filter(
      (x) => x.sex === sex && !x.qualifier && compose(inv, x.relation).includes("parent") && x.givenToks.length,
    );
    const got = OC.relatives.filter((y) => y.relation === "parent" && y.sex === sex && !y.qualifier && y.givenToks.length);
    if (exp.length === 1 && got.length === 1 && corrobMatch(exp[0], got[0]) === 0 && tokenMatch(exp[0].givenToks[0], got[0].givenToks[0]) === 0) {
      // For the loose-name gate, only when no name of one is a variant of a name of the other.
      const names = (n: PNode) => [...n.givenToks, ...n.nicknames.map(fold)];
      if (!names(exp[0]).some((a) => names(got[0]).some((b) => looseMatch(a, b)))) contradicted = true;
      add(t, -2.5, `${sex === "M" ? "father" : "mother"} differs: ${exp[0].fullName} vs ${got[0].fullName}`);
    }
  }
  if (base(m.relation) === "spouse") {
    const sp = OC.relatives.filter((y) => y.relation === "spouse");
    if (sp.length && !sp.some((y) => corrobMatch(O.subject, y) > 0)) {
      const diedFirst = m.deceased === true;
      add(t, diedFirst ? -2.5 : -1.0, `${OC.row.id} names a different spouse (${sp.map((y) => y.fullName).join(", ")})`);
    }
  }
  // A better explanation. Shared relatives say m belongs to C's family, not
  // which member m is: only the name can tell siblings apart. If m is not C, m
  // is (recipRel ∘ m.relation) of C (for a sibling with the same parents, C's
  // sibling). If C's own notice names someone in that relation whose name fits
  // m as well as C's does, m may well be that person; if it fits better, m is,
  // and the candidate is dropped ("brother Herbie" in a sister's notice, when
  // Bert's notice lists a brother Herbie of his own).
  const alt = recipRel
    ? compose(recipRel, m.relation).filter((r) => r !== "self")
    : parents > 0 && m.relation === "sibling"
      ? (["sibling"] as Relation[])
      : [];
  if (alt.length) {
    const m0 = m.givenToks[0];
    const fit = (names: string[]) => Math.max(0, ...names.map((g) => tokenMatch(m0, g) || (looseMatch(m0, g) ? 0.5 : 0)));
    const C = OC.subject;
    const own = fit([...C.givenToks, ...C.nicknames.map(fold)]);
    let bestAlt: { y: PNode; f: number } | null = null;
    for (const y of OC.relatives) {
      if (y === recipY || !relIn(y.relation, alt) || (m.sex && y.sex && m.sex !== y.sex)) continue;
      // Surnames must meet, except for a sister, who may go by her married name.
      const marriedSister = y.relation === "sibling" && y.sex === "F";
      if (y.sKeys.length && m.sKeys.length && !y.sKeys.some((k) => m.sKeys.includes(k)) && !marriedSister) continue;
      const f = fit([...y.givenToks.slice(0, 1), ...y.nicknames.map(fold)]);
      if (f > 0 && f >= own && (!bestAlt || f > bestAlt.f)) bestAlt = { y, f };
    }
    if (bestAlt && bestAlt.f > own) explained = true;
    else if (bestAlt) add(t, -3.0, `${OC.row.id} names its own ${bestAlt.y.relationText ?? bestAlt.y.relation} ${bestAlt.y.fullName}, who fits as well`);
  }
  return { reciprocal, parents, contradicted, explained };
}

export interface Context {
  nodes: PNode[];
  obits: Map<string, Obit>;
  subjectIndex: Map<string, number[]>;
  freq: Map<string, number>; // name key -> number of obituaries naming it
  decisions: Map<string, { decision: string }>;
}

function indexKeys(n: PNode, all: boolean): string[] {
  const keys: string[] = [];
  const toks = all ? n.givenToks : n.givenToks.slice(0, 1);
  const names = [...toks, ...(all ? n.nicknames.map(fold) : [])];
  for (const s of n.sKeys) {
    for (const g of names) {
      if (g.length === 1) keys.push(`${s}|#${g}`);
      else for (const k of givenKeys(g)) keys.push(`${s}|${k}`);
    }
  }
  return [...new Set(keys)];
}

/** Surname x loose given-name keys (looseKeys), for variants the exact keys miss. */
function looseIndexKeys(n: PNode, all: boolean): string[] {
  const toks = all ? n.givenToks : n.givenToks.slice(0, 1);
  const keys: string[] = [];
  for (const s of n.sKeys) for (const g of [...toks, ...n.nicknames.map(fold)]) for (const k of looseKeys(g)) keys.push(`${s}|${k}`);
  return [...new Set(keys)];
}

export function buildSubjectIndex(obits: Map<string, Obit>): Map<string, number[]> {
  const idx = new Map<string, number[]>();
  for (const o of obits.values()) {
    for (const k of [...indexKeys(o.subject, true), ...looseIndexKeys(o.subject, true)]) {
      const l = idx.get(k) ?? [];
      l.push(o.subject.idx);
      idx.set(k, l);
    }
  }
  return idx;
}

export function nameFrequency(obits: Map<string, Obit>): Map<string, number> {
  const seen = new Map<string, Set<string>>();
  for (const o of obits.values()) {
    for (const n of [o.subject, ...o.relatives]) {
      for (const k of nameKeys(n)) {
        const s = seen.get(k) ?? new Set();
        s.add(o.row.id);
        seen.set(k, s);
      }
    }
  }
  return new Map([...seen].map(([k, s]) => [k, s.size]));
}

function lookup(ctx: Context, n: PNode): number[] {
  const out = new Set<number>();
  for (const k of indexKeys(n, false)) for (const i of ctx.subjectIndex.get(k) ?? []) out.add(i);
  // A mention known by nickname ("Bunny") or by middle name.
  for (const nick of n.nicknames)
    for (const s of n.sKeys) for (const k of givenKeys(nick)) for (const i of ctx.subjectIndex.get(`${s}|${k}`) ?? []) out.add(i);
  // A shortened or variant spelling of the subject's name (Glen / Glenwood, Reta / Rita).
  for (const k of looseIndexKeys(n, false)) for (const i of ctx.subjectIndex.get(k) ?? []) out.add(i);
  return [...out];
}

function finish(
  ctx: Context,
  kind: CandidateKind,
  a: number,
  b: number,
  t: Terms,
  material: boolean,
  extra: [number, number][] = [],
  requireSupport = false,
): Candidate {
  let p = sigmoid(t.logit);
  const supported = t.support || !requireSupport;
  if (!supported && p >= 0.85) {
    p = 0.84;
    t.against.push("name and dates only — held for review (cap 0.84)");
  }
  return { id: candidateId(ctx.nodes, a, b), kind, a, b, extra, logit: t.logit, p, supported, for: t.for, against: t.against, material };
}

// ---------------------------------------------------------------------------
// Phase 1: duplicate obituaries of the same person

function shingles(text: string): Set<string> {
  const w = fold(text).split(" ").filter((x) => x.length > 1);
  const s = new Set<string>();
  for (let i = 0; i + 2 < w.length; i++) s.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return s;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export function duplicateCandidates(ctx: Context): Candidate[] {
  const out: Candidate[] = [];
  const sh = new Map<string, Set<string>>();
  const shOf = (o: Obit) => {
    let s = sh.get(o.row.id);
    if (!s) sh.set(o.row.id, (s = shingles(o.text)));
    return s;
  };
  for (const o of ctx.obits.values()) {
    const s = o.subject;
    const seen = new Set<number>();
    for (const k of indexKeys(s, true)) {
      for (const ci of ctx.subjectIndex.get(k) ?? []) {
        if (ci <= s.idx || seen.has(ci)) continue;
        seen.add(ci);
        const c = ctx.nodes[ci];
        const OC = ctx.obits.get(c.obit)!;
        if (s.sex && c.sex && s.sex !== c.sex) continue;
        const t = newTerms(-3.0, "prior: two notices rarely share a name");
        const rej = nameTerms(s, c, t);
        if (rej) continue;
        const ds = s.deathDate && /^\d{4}-\d{2}-\d{2}$/.test(s.deathDate) ? s.deathLo : null;
        const dc = c.deathDate && /^\d{4}-\d{2}-\d{2}$/.test(c.deathDate) ? c.deathLo : null;
        if (ds != null && dc != null) {
          const d = Math.abs(ds - dc);
          if (d > 45) continue;
          add(t, d <= 3 ? 3.0 : d <= 14 ? 2.0 : 0.5, `death dates ${s.deathDate} / ${c.deathDate}`, d <= 3);
        } else {
          const ys = s.deathDate?.slice(0, 4), yc = c.deathDate?.slice(0, 4);
          if (ys && yc && ys !== yc) continue;
          const ca = o.row.source_created_at?.slice(0, 10), cb = OC.row.source_created_at?.slice(0, 10);
          if (ca && cb) {
            const d = Math.abs(Date.parse(ca) - Date.parse(cb)) / 86_400_000;
            if (d <= 10) add(t, 1.5, `posted ${Math.round(d)} days apart`);
            else if (d > 400 && !(ys && yc)) add(t, -1.5, `posted ${Math.round(d)} days apart`);
          }
        }
        if (s.birthYear && c.birthYear) {
          if (Math.abs(s.birthYear[0] - c.birthYear[0]) > 1 && Math.abs(s.birthYear[1] - c.birthYear[1]) > 1) continue;
          if (s.birthDate && c.birthDate && s.birthDate === c.birthDate) add(t, 1.5, `same birth date ${s.birthDate}`, true);
        }
        if (o.text.length > 40 && OC.text.length > 40) {
          const j = jaccard(shOf(o), shOf(OC));
          if (j >= 0.5) add(t, 3.0, `texts nearly identical (similarity ${round2(j)})`, true);
          else if (j >= 0.25) add(t, 1.8, `texts similar (${round2(j)})`, true);
          else if (j >= 0.1) add(t, 0.6, `texts overlap (${round2(j)})`);
          else if (o.text.length > 200 && OC.text.length > 200) add(t, -1.0, `texts unrelated (${round2(j)})`);
        }
        if (o.relatives.length && OC.relatives.length) {
          let shared = 0;
          const used = new Set<number>();
          for (const x of o.relatives) {
            const y = OC.relatives.find((y) => !used.has(y.idx) && base(y.relation) === base(x.relation) && corrobMatch(x, y) > 0);
            if (y) {
              used.add(y.idx);
              shared++;
            }
          }
          if (shared >= 3) add(t, 2.5, `${shared} relatives in common`, true);
          else if (shared > 0) add(t, 1.0, `${shared} relative(s) in common`, true);
          else if (o.relatives.length >= 4 && OC.relatives.length >= 4) add(t, -2.0, "no relatives in common");
        }
        if (o.row.funeral_home === OC.row.funeral_home) add(t, 0.3, "same funeral home");
        // Without texts to compare there is nothing more to ask for.
        if (o.text.length <= 40 || OC.text.length <= 40) t.support = true;
        out.push(finish(ctx, "duplicate-subject", s.idx, ci, t, true, [], true));
      }
    }
  }
  return out;
}

const POS_DAY = 1e8;
/** Relations for which a loose name variant may merge (see mentionSubjectCandidates). */
const LOOSE_RELS = new Set<Relation>(["sibling", "parent", "child", "spouse"]);
const NEG_DAY = -1e8;

// ---------------------------------------------------------------------------
// Phase 2: a relative named in one obituary is the subject of another

/**
 * A full sibling named without a surname ("sisters Beatrice and Lois") has
 * the subject's birth surname: m with that surname, for lookup and scoring
 * only, or null.
 */
function withSiblingSurname(m: PNode, O: Obit): PNode | null {
  if (m.relation !== "sibling" || m.qualifier) return null;
  const birth = O.subject.maiden ?? O.subject.surname;
  const k = surnameKey(birth);
  return k ? { ...m, surname: birth, sKeys: [k] } : null;
}

export function mentionSubjectCandidates(ctx: Context, cl: Clusters): Candidate[] {
  const out: Candidate[] = [];
  for (const O of ctx.obits.values()) {
    for (const named of O.relatives) {
      if (!named.givenToks.length) continue;
      const m = named.sKeys.length ? named : withSiblingSurname(named, O);
      if (!m) continue;
      const inferredSurname = m !== named;
      const passing: { c: PNode; t: Terms; relax: boolean; pending: boolean }[] = [];
      for (const ci of lookup(ctx, m)) {
        const c = ctx.nodes[ci];
        if (c.obit === m.obit || cl.same(ci, O.subject.idx)) continue;
        if (m.sex && c.sex && m.sex !== c.sex) continue;
        const age = ageCheck(m.relation, O.subject.birthYear, c.birthYear);
        if (age === false) continue;
        const t = newTerms(-2.2, "prior: most relatives have no notice here");
        if (nameTerms(m, c, t, false, true)) continue;
        // A surname taken from the sibling's notice is as weak as a loose variant.
        if (inferredSurname) {
          t.loose = true;
          t.for.push(`surname ${m.surname} taken from ${O.row.id}'s subject`);
        }
        // A survivor/predeceased flag that contradicts the dates is often an
        // extraction slip ("husband of the Clara" read as a survivor): penalise
        // heavily and drop that flag's bound if the merge is taken.
        let relax = false;
        if (Math.max(m.deathLo, c.deathLo) > Math.min(m.deathHi, c.deathHi) + 7) {
          add(t, -3.0, `named as ${m.deceased ? "predeceased" : "a survivor"} but ${c.obit} died ${c.deathDate ?? "?"} (extraction slip?)`);
          relax = true;
        }
        if (age) add(t, 0.5, "ages consistent with the relation");
        if (!relax && m.deceased === true && c.deathHi < POS_DAY) add(t, 0.6, `predeceased; ${c.obit} died ${c.deathDate ?? "earlier"}`);
        else if (!relax && m.deceased === false && c.deathLo > NEG_DAY) add(t, 0.3, `survivor; ${c.obit} died later (${c.deathDate ?? "?"})`);
        placeTerms(m.residence, c.residence, t);
        const OC = ctx.obits.get(c.obit)!;
        const co = corroboration(m, O, OC, t);
        if (co.explained) continue;
        // A loose name variant counts only for close family, and only when the
        // context agrees: C's own notice names O's subject in the inverse relation
        // or both notices name the same parents, no parent is named differently,
        // and the dates fit.
        if (t.loose && (!LOOSE_RELS.has(base(m.relation)) || !(co.reciprocal || co.parents > 0) || co.contradicted || relax)) continue;
        passing.push({ c, t, relax, pending: !OC.ext && OC.text.length > 40 });
      }
      if (!passing.length) continue;
      // Commonness: how many subjects fit, and how often the name occurs at all.
      const n = new Set(passing.map((x) => cl.find(x.c.idx))).size;
      const f = Math.max(0, ...nameKeys(m).map((k) => ctx.freq.get(k) ?? 0));
      for (const { c, t, relax, pending } of passing) {
        if (n > 1) add(t, -Math.log(n), `${n} notices fit this name`);
        if (f > 4) add(t, -0.35 * Math.log(f / 4), `name is common (${f} notices)`);
        const cand = finish(ctx, "mention-subject", m.idx, c.idx, t, !pending, [], true);
        if (relax) cand.relax = [m.idx];
        if (pending) cand.deferred = true;
        out.push(cand);
      }
    }
  }
  return out;
}


// ---------------------------------------------------------------------------
// Phase 3: the same relative named in two related obituaries

interface Link {
  o1: string;
  o2: string;
  rels: Relation[]; // what the subject of o2 can be to the subject of o1
}

/** Pairs of obituaries whose subjects are related, from the current clusters. */
export function obituaryLinks(ctx: Context, cl: Clusters): Link[] {
  const links = new Map<string, Link>();
  const put = (o1: string, o2: string, rels: Relation[]) => {
    if (o1 === o2 || !rels.length) return;
    const k = `${o1}|${o2}`;
    const l = links.get(k);
    if (l) l.rels = [...new Set([...l.rels, ...rels])];
    else links.set(k, { o1, o2, rels });
  };
  for (const root of cl.allRoots()) {
    const mem = cl.members(root);
    if (mem.length < 2) continue;
    const ns = mem.map((i) => ctx.nodes[i]);
    for (const x of ns) {
      for (const y of ns) {
        if (x === y) continue;
        // x is in o1 with relation rx to S1; y in o2 with relation ry to S2.
        // S2 is (rx ∘ inverse(ry)) of S1.
        const rels = x.isSubject && y.isSubject ? (["self"] as Relation[]) : compose(x.relation, INVERSE[y.relation]);
        put(x.obit, y.obit, rels.filter((r) => r !== "self" || (x.isSubject && y.isSubject)));
      }
    }
  }
  return [...links.values()];
}

function contextPrior(rels: Relation[]): [number, string] {
  if (rels.includes("self")) return [1.0, "duplicate notices of one person"];
  if (rels.length === 1 && base(rels[0]) === "spouse") return [0.5, "the two subjects were spouses"];
  if (rels.length === 1 && ["sibling", "parent", "child"].includes(rels[0])) return [-0.3, `the two subjects are ${rels[0] === "sibling" ? "siblings" : "parent and child"}`];
  return [-0.8, `the two subjects are related (${rels.join("/")})`];
}

function hasEdges(o: Obit, n: PNode): boolean {
  if (["spouse", "partner", "former_spouse", "parent", "child", "sibling"].includes(n.relation)) return true;
  if (n.spouseRef || n.viaRef) return true;
  return o.relatives.some((r) => r.viaRef === n.ref || r.spouseRef === n.ref);
}

export function mentionMentionCandidates(ctx: Context, cl: Clusters): Candidate[] {
  const out: Candidate[] = [];
  const seen = new Set<string>();
  for (const link of obituaryLinks(ctx, cl)) {
    if (link.o1 > link.o2) continue; // each unordered pair once (links are symmetric)
    const O1 = ctx.obits.get(link.o1)!, O2 = ctx.obits.get(link.o2)!;
    const [prior, why] = contextPrior(link.rels);
    const found: { m1: PNode; m2: PNode; t: Terms }[] = [];
    for (const m1 of O1.relatives) {
      if (!m1.givenToks.length) continue;
      for (const m2 of O2.relatives) {
        if (!m2.givenToks.length || cl.same(m1.idx, m2.idx)) continue;
        if (cl.same(m1.idx, O2.subject.idx) || cl.same(m2.idx, O1.subject.idx)) continue;
        const expected = link.rels.flatMap((r) => compose(r, m2.relation)).filter((r) => r !== "self");
        if (!relIn(m1.relation, expected)) continue;
        if (m1.sex && m2.sex && m1.sex !== m2.sex) continue;
        if (cl.conflict(m1.idx, m2.idx)) continue;
        const t = newTerms(prior, `context: ${why}; ${m1.relationText} / ${m2.relationText}`);
        if (nameTerms(m1, m2, t, SOFT_GIVEN.has(base(m1.relation)) && base(m1.relation) === base(m2.relation))) continue;
        placeTerms(m1.residence, m2.residence, t);
        const p1 = m1.spouseRef ? O1.byRef.get(m1.spouseRef) : undefined;
        const p2 = m2.spouseRef ? O2.byRef.get(m2.spouseRef) : undefined;
        if (p1 && p2) {
          const s = corrobMatch(p1, p2, true);
          if (s) add(t, s === 2 ? 1.5 : 0.8, `spouses match (${p1.fullName} / ${p2.fullName})`, true);
          else if (p1.givenToks.length && p2.givenToks.length && tokenMatch(p1.givenToks[0], p2.givenToks[0]) === 0)
            add(t, -1.5, `spouses differ (${p1.fullName} / ${p2.fullName})`);
        }
        found.push({ m1, m2, t });
      }
    }
    // Ambiguity: one mention fitting several on the other side.
    const c1 = new Map<number, number>(), c2 = new Map<number, number>();
    for (const f of found) {
      c1.set(f.m1.idx, (c1.get(f.m1.idx) ?? 0) + 1);
      c2.set(f.m2.idx, (c2.get(f.m2.idx) ?? 0) + 1);
    }
    for (const { m1, m2, t } of found) {
      const k = Math.max(c1.get(m1.idx)!, c2.get(m2.idx)!);
      if (k > 1) add(t, -Math.log(k), `${k} people on the other side fit`);
      const id = candidateId(ctx.nodes, m1.idx, m2.idx);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(finish(ctx, "mention-mention", m1.idx, m2.idx, t, hasEdges(O1, m1) || hasEdges(O2, m2)));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Couples named the same way in two obituaries ("son of the late Fred and Ida
// (Doucet) LeBlanc" in two siblings' notices).

const SOFT_GIVEN = new Set<Relation>(["parent", "grandparent", "parent_in_law", "spouse"]);
const COUPLE_RELS = new Set<Relation>(["parent", "grandparent", "parent_in_law", "sibling", "child", "aunt_uncle"]);

export function coupleCandidates(ctx: Context, cl: Clusters): Candidate[] {
  const groups = new Map<string, [PNode, PNode][]>();
  for (const o of ctx.obits.values()) {
    for (const m of o.relatives) {
      if (!m.spouseRef || !COUPLE_RELS.has(m.relation)) continue;
      const p = o.byRef.get(m.spouseRef);
      if (!p || p.idx < m.idx || p.relation !== m.relation) continue;
      if (!m.givenToks.length || !p.givenToks.length) continue;
      const sk = m.sKeys[0] ?? p.sKeys[0];
      if (!sk) continue;
      const pair = [givenKeys(m.givenToks[0])[0], givenKeys(p.givenToks[0])[0]].sort().join("+");
      const k = `${m.relation}|${pair}|${sk}`;
      const l = groups.get(k) ?? [];
      l.push([m, p]);
      groups.set(k, l);
    }
  }
  const out: Candidate[] = [];
  for (const [k, list] of groups) {
    if (list.length < 2) continue;
    const rel = k.split("|")[0] as Relation;
    const nObits = new Set(list.map(([m]) => m.obit)).size;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        let [a1, a2] = list[i];
        const [b1, b2] = list[j];
        if (a1.obit === b1.obit) continue;
        // Align the two couples by first name.
        if (tokenMatch(a1.givenToks[0], b1.givenToks[0]) < tokenMatch(a2.givenToks[0], b1.givenToks[0])) [a1, a2] = [a2, a1];
        if (cl.same(a1.idx, b1.idx) && cl.same(a2.idx, b2.idx)) continue;
        if (cl.conflict(a1.idx, b1.idx) && !cl.same(a1.idx, b1.idx)) continue;
        if (cl.conflict(a2.idx, b2.idx) && !cl.same(a2.idx, b2.idx)) continue;
        const S1 = ctx.obits.get(a1.obit)!.subject, S2 = ctx.obits.get(b1.obit)!.subject;
        if (rel === "parent" && ageCheck("sibling", S1.birthYear, S2.birthYear) === false) continue;
        const prior = rel === "parent" || rel === "grandparent" || rel === "parent_in_law" ? -0.3 : -1.0;
        const t = newTerms(prior, `both notices name the couple as ${rel}`);
        const t1 = newTerms(0, ""), t2 = newTerms(0, "");
        if (nameTerms(a1, b1, t1) || nameTerms(a2, b2, t2)) continue;
        add(t, 0.6 * t1.logit, `names ${a1.fullName} / ${b1.fullName}`, t1.support);
        add(t, 0.6 * t2.logit, `names ${a2.fullName} / ${b2.fullName}`, t2.support);
        t.against.push(...t1.against, ...t2.against);
        if (nObits > 2) add(t, -0.5 * Math.log(nObits / 2), `${nObits} notices name a couple like this`);
        const material = true;
        out.push(finish(ctx, "couple", a1.idx, b1.idx, t, material, [[a2.idx, b2.idx]]));
      }
    }
  }
  return out;
}


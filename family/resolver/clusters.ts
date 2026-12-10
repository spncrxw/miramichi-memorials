// Union-find over person nodes with merge constraints.
import type { PNode } from "./model";

interface Root {
  members: number[];
  obits: Set<string>; // at most one node per obituary
  subjects: number; // subject nodes in the cluster
  sex: "M" | "F" | null;
  deathLo: number; // latest date the person is known alive
  deathHi: number; // earliest date the person is known dead
}

export interface MergeRecord {
  a: number;
  b: number;
  score: number;
  kind: string;
  reasons: string[];
  candidateId: string;
  adjudicated: boolean;
}

const SLACK_DAYS = 7;
// Duplicate notices sometimes disagree on the death date (a month typed wrong);
// the duplicate scorer allows up to 45 days, and so does the merge.
const DUP_SLACK_DAYS = 45;
const NEG = -1e9;
const POS = 1e9;

export class Clusters {
  private parent: Int32Array;
  private roots = new Map<number, Root>();
  /** Nodes whose survivor/predeceased bound was dropped (judged an extraction slip). */
  private relaxed = new Set<number>();
  /** Highest accepted merge score each node took part in (absent = never merged). */
  readonly membership = new Map<number, number>();
  readonly merges: MergeRecord[] = [];

  constructor(private nodes: PNode[]) {
    this.parent = new Int32Array(nodes.length);
    for (const n of nodes) {
      this.parent[n.idx] = n.idx;
      this.roots.set(n.idx, {
        members: [n.idx],
        obits: new Set([n.obit]),
        subjects: n.isSubject ? 1 : 0,
        sex: n.sex,
        deathLo: n.deathLo,
        deathHi: n.deathHi,
      });
    }
  }

  find(i: number): number {
    while (this.parent[i] !== i) {
      this.parent[i] = this.parent[this.parent[i]];
      i = this.parent[i];
    }
    return i;
  }

  same(a: number, b: number): boolean {
    return this.find(a) === this.find(b);
  }

  members(i: number): number[] {
    return this.roots.get(this.find(i))!.members;
  }

  hasSubject(i: number): boolean {
    return this.roots.get(this.find(i))!.subjects > 0;
  }

  private bounds(members: number[], relax: number[]): [number, number] {
    let lo = NEG, hi = POS;
    for (const m of members) {
      if (this.relaxed.has(m) || relax.includes(m)) continue;
      lo = Math.max(lo, this.nodes[m].deathLo);
      hi = Math.min(hi, this.nodes[m].deathHi);
    }
    return [lo, hi];
  }

  /** Why a and b cannot be merged, or null if they can. */
  conflict(a: number, b: number, allowSubjects = false, relax: number[] = []): string | null {
    const ra = this.find(a), rb = this.find(b);
    if (ra === rb) return "already merged";
    const A = this.roots.get(ra)!, B = this.roots.get(rb)!;
    for (const o of B.obits) if (A.obits.has(o)) return `both appear in ${o}`;
    if (A.sex && B.sex && A.sex !== B.sex) return "sex differs";
    if (A.subjects > 0 && B.subjects > 0 && !allowSubjects) return "two obituary subjects";
    const [lo, hi] = relax.length
      ? this.bounds([...A.members, ...B.members], relax)
      : [Math.max(A.deathLo, B.deathLo), Math.min(A.deathHi, B.deathHi)];
    if (lo > hi + (allowSubjects ? DUP_SLACK_DAYS : SLACK_DAYS)) return "dates inconsistent (alive in one notice after death in another)";
    return null;
  }

  merge(a: number, b: number, rec: Omit<MergeRecord, "a" | "b">, relax: number[] = []): boolean {
    if (this.conflict(a, b, rec.kind === "duplicate-subject", relax)) return false;
    let ra = this.find(a), rb = this.find(b);
    let A = this.roots.get(ra)!, B = this.roots.get(rb)!;
    if (A.members.length < B.members.length) {
      [ra, rb] = [rb, ra];
      [A, B] = [B, A];
    }
    this.parent[rb] = ra;
    for (const m of B.members) A.members.push(m);
    for (const o of B.obits) A.obits.add(o);
    A.subjects += B.subjects;
    A.sex = A.sex ?? B.sex;
    for (const r of relax) this.relaxed.add(r);
    if (relax.length) [A.deathLo, A.deathHi] = this.bounds(A.members, []);
    else {
      const lo = Math.max(A.deathLo, B.deathLo), hi = Math.min(A.deathHi, B.deathHi);
      if (lo > hi + SLACK_DAYS) {
        // Duplicate notices with conflicting death dates: the death is somewhere in between.
        A.deathLo = Math.min(A.deathLo, B.deathLo);
        A.deathHi = Math.max(A.deathHi, B.deathHi);
      } else [A.deathLo, A.deathHi] = [lo, hi];
    }
    this.roots.delete(rb);
    for (const n of [a, b]) this.membership.set(n, Math.max(this.membership.get(n) ?? 0, rec.score));
    this.merges.push({ a, b, ...rec });
    return true;
  }

  allRoots(): number[] {
    return [...this.roots.keys()];
  }
}

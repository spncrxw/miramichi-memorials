"use client";

import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Qualifier, ShownLevel, TreeCard, TreeChunk, TreeEdge } from "@/lib/family";
import { LINE_STYLE, ProofBadge } from "@/components/family/ProofBadge";

/**
 * The family diagram as an expandable tree, centred on one person. Ancestors
 * open upward and descendants (with their spouses) downward, one generation
 * per arrow, loaded from /api/tree as the reader asks for them, so even the
 * city's largest connected family (tens of thousands of people) is only ever
 * drawn a branch at a time. Selecting a name re-centres the tree on that
 * person's own page.
 *
 * Without JavaScript the first three generations still render as links and
 * the arrows are left out. Every card carries its link's proof level, and
 * possible or unproven links are drawn dashed in violet.
 */

// Geometry, in rem (so the Display panel's larger text scales the drawing).
const W = 10.5; // card width
const H = 5.75; // card height
const GAP = 1; // between brothers and sisters
const FAMILY_GAP = 2.5; // between the children of different couples
const PAIR = 2.25; // between a couple
const ROW_GAP = 4.25; // between generations (room for the arrows)
const PAD = 1.5;
const STEP = H + ROW_GAP;
/** Blank space kept on the short side so the person's card can sit mid-frame. */
const CENTRE_ROOM = 32;

export interface SiblingCard {
  id: string;
  name: string;
  years: string | null;
  label: string;
  level: ShownLevel;
  qualifier: Qualifier | null;
}

type Sex = TreeCard["sex"];
type Role = "focus" | "ancestor" | "descendant" | "partner" | "sibling";

interface Placed {
  key: string;
  id: string;
  name: string;
  years: string | null;
  x: number; // left edge
  row: number; // negative = ancestors, 0 = the person, positive = descendants
  role: Role;
  label: string;
  level: ShownLevel | null;
  upKey?: string;
  downKey?: string;
}

interface Line {
  d: string;
  level: ShownLevel;
}

const LEVEL_RANK: Record<ShownLevel, number> = { proven: 0, probable: 1, possible: 2, unproven: 3 };
const weakest = (a: ShownLevel, b: ShownLevel) => (LEVEL_RANK[b] > LEVEL_RANK[a] ? b : a);
const strongest = (a: ShownLevel, b: ShownLevel) => (LEVEL_RANK[b] < LEVEL_RANK[a] ? b : a);
const pick = (sex: Sex, m: string, f: string, any: string) =>
  sex === "M" ? m : sex === "F" ? f : any;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const EPS = 0.01;

function generation(depth: number, m: string, f: string, any: string, sex: Sex): string {
  const base = pick(sex, m, f, any);
  if (depth === 2) return `Grand${base.toLowerCase()}`;
  if (depth === 3) return `Great-grand${base.toLowerCase()}`;
  if (depth >= 4) return `${depth - 2}× great-grand${base.toLowerCase()}`;
  return base;
}

function ancestorLabel(depth: number, sex: Sex, q: Qualifier | null): string {
  const base = generation(depth, "Father", "Mother", "Parent", sex);
  if (q === "step") return depth === 1 ? `Step${base.toLowerCase()}` : `Step-${base.toLowerCase()}`;
  if (q === "adoptive") return `Adoptive ${base.toLowerCase()}`;
  return base;
}

function descendantLabel(depth: number, sex: Sex, q: Qualifier | null): string {
  const base = generation(depth, "Son", "Daughter", "Child", sex);
  if (q === "step") return depth === 1 ? `Step${base.toLowerCase()}` : `Step-${base.toLowerCase()}`;
  if (q === "adoptive") return `Adopted ${base.toLowerCase()}`;
  return base;
}

function partnerLabel(anchorDepth: number, sex: Sex, level: ShownLevel | null, q: Qualifier | null) {
  if (level === null) return "Co-parent";
  if (q === "partner") return "Partner";
  if (q === "former") return `Former ${pick(sex, "husband", "wife", "spouse")}`;
  if (anchorDepth === 0) return pick(sex, "Husband", "Wife", "Spouse");
  if (anchorDepth === 1) return pick(sex, "Son-in-law", "Daughter-in-law", "In-law");
  if (anchorDepth === 2) return pick(sex, "Grandson-in-law", "Granddaughter-in-law", "In-law");
  return "In-law";
}

function rowTitle(row: number, name: string): string {
  if (row === 0) return `${name}, with brothers, sisters and spouses`;
  const d = Math.abs(row);
  return row < 0
    ? generation(d, "Parents", "Parents", "Parents", null)
    : `${generation(d, "Children", "Children", "Children", null)} and their spouses`;
}

interface Anc {
  key: string;
  id: string;
  depth: number;
  level: ShownLevel | null;
  qualifier: Qualifier | null;
  parents: Anc[];
}

interface Desc {
  key: string;
  id: string;
  depth: number;
  level: ShownLevel | null;
  qualifier: Qualifier | null;
  /** The unit, left to right: [second partner] person [first partner, others]. */
  partners: { id: string; level: ShownLevel | null; qualifier: Qualifier | null; side: "L" | "R" }[];
  /** Children by their other parent, in the order the couples stand. */
  groups: { partner: string | null; kids: Desc[] }[];
}

/** How a person's unit and the children below it sit, relative to their card's left edge. */
interface Arranged {
  l: number;
  r: number;
  partnerX: Map<string, number>;
  kidX: Map<string, number>;
  /** Where each couple's line to its children starts (x), by group. */
  stems: number[];
  /** Whether a group's stem had to fall outside its own children (rare): its bus is lowered. */
  stray: boolean[];
}

/**
 * Place groups left to right, in order, at least `gap` apart, each as close
 * as it can get to its ideal left edge while staying within [lo, hi] (so its
 * couple's line drops onto its own children). Pool-adjacent-violators: merge
 * neighbours that collide and centre the merged block on their mean wish.
 */
function pack(items: { w: number; ideal: number; lo: number; hi: number }[], gap: number): number[] {
  type Block = { ids: number[]; offs: number[]; w: number; x: number };
  const solve = (b: Block) => {
    let lo = -Infinity;
    let hi = Infinity;
    let sum = 0;
    b.ids.forEach((id, i) => {
      const it = items[id];
      lo = Math.max(lo, it.lo - b.offs[i]);
      hi = Math.min(hi, it.hi - b.offs[i]);
      sum += it.ideal - b.offs[i];
    });
    const want = sum / b.ids.length;
    return lo <= hi ? clamp(want, lo, hi) : (lo + hi) / 2;
  };
  const blocks: Block[] = [];
  items.forEach((it, id) => {
    let b: Block = { ids: [id], offs: [0], w: it.w, x: clamp(it.ideal, it.lo, it.hi) };
    for (let prev = blocks.at(-1); prev && prev.x + prev.w + gap > b.x + EPS; prev = blocks.at(-1)) {
      blocks.pop();
      const shift = prev.w + gap;
      b = {
        ids: [...prev.ids, ...b.ids],
        offs: [...prev.offs, ...b.offs.map((o) => o + shift)],
        w: shift + b.w,
        x: 0,
      };
      b.x = solve(b);
    }
    blocks.push(b);
  });
  const out: number[] = [];
  for (const b of blocks) b.ids.forEach((id, i) => (out[id] = b.x + b.offs[i]));
  return out;
}

function layout(
  chunk: TreeChunk,
  focus: string,
  up: Set<string>,
  down: Set<string>,
  siblings: SiblingCard[]
): { cards: Placed[]; lines: Line[]; width: number; height: number; dy: number } {
  const cards: Placed[] = [];
  const lines: Line[] = [];
  const person = (id: string) => chunk.people[id];
  const onPath = (key: string, id: string) => key.split(/[/>]/).includes(id);
  const card = (id: string) => ({ name: person(id)?.name ?? "", years: person(id)?.years ?? null });

  /**
   * A family's lines: from the couple (or single parent) down to a bus, then
   * down to each child. Each piece is drawn once, as sure as the surest link
   * it carries, so overlapping strokes never darken or mix their dashes.
   */
  const surest = (drops: { level: ShownLevel }[]) =>
    drops.reduce((a, d) => strongest(a, d.level), "unproven" as ShownLevel);
  const drawFamily = (
    from: { x: number; y: number },
    busY: number,
    drops: { x: number; top: number; level: ShownLevel }[]
  ) => {
    if (!drops.length) return;
    if (Math.abs(from.y - busY) > EPS) {
      lines.push({ d: `M${from.x} ${from.y}V${busY}`, level: surest(drops) });
    }
    for (const side of [-1, 1]) {
      const out = drops
        .filter((d) => (d.x - from.x) * side > EPS)
        .sort((a, b) => (b.x - a.x) * side); // farthest first
      let level: ShownLevel = "unproven";
      out.forEach((d, i) => {
        level = strongest(level, d.level);
        lines.push({ d: `M${d.x} ${busY}H${out[i + 1]?.x ?? from.x}`, level });
      });
    }
    for (const d of drops) lines.push({ d: `M${d.x} ${busY}V${d.top}`, level: d.level });
  };

  // --- build the visible trees -------------------------------------------
  const anc = (id: string, key: string, depth: number, level: ShownLevel | null, q: Qualifier | null): Anc => {
    const fam = chunk.families[id];
    const parents =
      up.has(key) && fam
        ? fam.parents
            .filter((p) => person(p.id) && !onPath(key, p.id))
            .map((p) => anc(p.id, `${key}/${p.id}`, depth + 1, p.level, p.qualifier))
        : [];
    return { key, id, depth, level, qualifier: q, parents };
  };

  const desc = (
    id: string,
    key: string,
    depth: number,
    level: ShownLevel | null,
    q: Qualifier | null,
    spouses: TreeEdge[]
  ): Desc => {
    const fam = chunk.families[id];
    const open = down.has(key) && !!fam;
    // Spouses always stand beside a child; co-parents only once their children show.
    const ps = (open || depth === 0) && fam ? fam.partners : spouses;
    const partners = ps
      .filter((p) => person(p.id) && !onPath(key, p.id))
      .map((p, i) => ({ ...p, side: (i === 1 ? "L" : "R") as "L" | "R" }));
    const groups: Desc["groups"] = [];
    if (open && fam) {
      const left = partners.filter((p) => p.side === "L").map((p) => p.id);
      const right = partners.filter((p) => p.side === "R").map((p) => p.id);
      const known = new Set(partners.map((p) => p.id));
      for (const partner of [...left, null, ...right]) {
        const kids = fam.children
          .filter((c) => person(c.id) && !onPath(key, c.id))
          .filter((c) => (c.otherParent && known.has(c.otherParent) ? c.otherParent : null) === partner)
          .map((c) => desc(c.id, `${key}>${c.id}`, depth + 1, c.level, c.qualifier, c.spouses ?? []));
        if (kids.length) groups.push({ partner, kids });
      }
    }
    return { key, id, depth, level, qualifier: q, partners, groups };
  };

  // --- descendants: each couple's children centred under that couple --------
  const arranged = new Map<Desc, Arranged>();
  const arrange = (d: Desc): Arranged => {
    const done = arranged.get(d);
    if (done) return done;
    const left = d.partners.filter((p) => p.side === "L");
    const right = d.partners.filter((p) => p.side === "R");
    const partnerX = new Map<string, number>();
    left.forEach((p, i) => partnerX.set(p.id, -(left.length - i) * (W + PAIR)));
    right.forEach((p, i) => partnerX.set(p.id, (i + 1) * (W + PAIR)));
    const stemOf = (partner: string | null) => {
      if (partner === null) return W / 2;
      const px = partnerX.get(partner)!;
      if (Math.abs(px) < W + PAIR + EPS) return px < 0 ? -PAIR / 2 : W + PAIR / 2;
      return px + W / 2;
    };
    const groups = d.groups.map((g) => {
      let x = 0;
      const offs: number[] = [];
      for (const k of g.kids) {
        const a = arrange(k);
        offs.push(x - a.l);
        x += a.r - a.l + GAP;
      }
      return { w: x - GAP, offs, s: stemOf(g.partner), ideal: 0, lo: -Infinity, hi: Infinity };
    });
    // Each family's bus runs from its couple to its own children, so no other
    // family may stand between them: a family ends before the next couple's
    // stem and starts after the previous one's. Within that, centre it.
    const M = 1;
    groups.forEach((g, gi) => {
      const first = g.offs[0] + W / 2;
      const last = g.offs[g.offs.length - 1] + W / 2;
      g.ideal = g.s - (first + last) / 2;
      if (gi > 0) g.lo = groups[gi - 1].s + M;
      if (gi < groups.length - 1) g.hi = groups[gi + 1].s - M - g.w;
    });
    const xs = pack(groups, FAMILY_GAP);
    const kidX = new Map<string, number>();
    let l = left.length ? -left.length * (W + PAIR) : 0;
    let r = W + right.length * (W + PAIR);
    const stray: boolean[] = [];
    d.groups.forEach((g, gi) => {
      const gr = groups[gi];
      g.kids.forEach((k, ki) => kidX.set(k.key, xs[gi] + gr.offs[ki]));
      l = Math.min(l, xs[gi]);
      r = Math.max(r, xs[gi] + gr.w);
      stray.push(xs[gi] < gr.lo - EPS || xs[gi] > gr.hi + EPS);
    });
    const out = { l, r, partnerX, kidX, stems: groups.map((g) => g.s), stray };
    arranged.set(d, out);
    return out;
  };

  // --- ancestors: a pedigree, each couple centred over the person -----------
  const sep = (a: Anc, b: Anc) => (a.parents.length || b.parents.length ? PAIR * 2 : PAIR);
  const ancW = (a: Anc): number =>
    a.parents.length
      ? Math.max(
          W,
          a.parents.reduce((s, p, i) => s + ancW(p) + (i ? sep(a.parents[i - 1], p) : 0), 0)
        )
      : W;

  // --- placement -----------------------------------------------------------
  const at = new Map<string, Placed>();
  const put = (p: Placed) => {
    cards.push(p);
    at.set(p.key, p);
    return p;
  };
  const mid = (p: Placed) => p.x + W / 2;
  const top = (row: number) => row * STEP; // relative; normalised at the end

  const placeDesc = (d: Desc, x: number, row: number): Placed => {
    const info = person(d.id);
    const a = arrange(d);
    const self = put({
      key: d.key,
      id: d.id,
      ...card(d.id),
      x,
      row,
      role: d.depth === 0 ? "focus" : "descendant",
      label: d.depth === 0 ? "This page" : descendantLabel(d.depth, info?.sex ?? null, d.qualifier),
      level: d.level,
      upKey: d.depth === 0 && info && info.parentCount > 0 ? "f" : undefined,
      downKey: info && info.childCount > 0 ? d.key : undefined,
    });
    const y = top(row) + H / 2;
    for (const p of d.partners) {
      const px = x + a.partnerX.get(p.id)!;
      put({
        key: `${d.key}+${p.id}`,
        id: p.id,
        ...card(p.id),
        x: px,
        row,
        role: "partner",
        label: partnerLabel(d.depth, person(p.id)?.sex ?? null, p.level, p.qualifier),
        level: p.level,
      });
      // Neighbours are joined directly; partners further out by a bracket below.
      const level = p.level ?? "probable";
      if (Math.abs(px - x) < W + PAIR + EPS) {
        const [l, r] = px < x ? [px, x] : [x, px];
        lines.push({ d: `M${l + W} ${y}H${r}`, level });
      } else {
        const yb = top(row) + H + 0.6;
        lines.push({ d: `M${x + W - 1.5} ${top(row) + H}V${yb}H${px + W / 2}V${top(row) + H}`, level });
      }
    }
    const childTop = top(row + 1);
    d.groups.forEach((g, gi) => {
      const sx = x + a.stems[gi];
      const adjacent = g.partner !== null && Math.abs(a.partnerX.get(g.partner)!) < W + PAIR + EPS;
      const from = { x: sx, y: adjacent ? y : top(row) + H };
      const bus = childTop - ROW_GAP / 2 + (a.stray[gi] ? 0.6 * (gi + 1) : 0);
      const drops = g.kids.map((k) => {
        const kc = placeDesc(k, x + a.kidX.get(k.key)!, row + 1);
        return { x: mid(kc), top: childTop, level: k.level ?? "probable" };
      });
      drawFamily(from, bus, drops);
    });
    return self;
  };

  const placeAnc = (a: Anc, cx: number, extra: { x: number; top: number; level: ShownLevel }[] = []) => {
    if (a.depth > 0) {
      const info = person(a.id);
      put({
        key: a.key,
        id: a.id,
        ...card(a.id),
        x: cx - W / 2,
        row: -a.depth,
        role: "ancestor",
        label: ancestorLabel(a.depth, info?.sex ?? null, a.qualifier),
        level: a.level,
        upKey: info && info.parentCount > 0 ? a.key : undefined,
      });
    }
    const childTop = top(-a.depth);
    const bus = childTop - ROW_GAP / 2;
    if (!a.parents.length) {
      // No parents drawn: brothers and sisters still share a bracket with the person.
      if (extra.length) drawFamily({ x: cx, y: bus }, bus, [...extra, { x: cx, top: childTop, level: surest(extra) }]);
      return;
    }
    const widths = a.parents.map(ancW);
    const total = widths.reduce((s, w, i) => s + w + (i ? sep(a.parents[i - 1], a.parents[i]) : 0), 0);
    let x = cx - total / 2;
    a.parents.forEach((p, i) => {
      if (i) x += sep(a.parents[i - 1], p);
      placeAnc(p, x + widths[i] / 2);
      x += widths[i];
    });
    // Lines from the parents down to this person (and their brothers and sisters).
    const ps = a.parents.map((p) => ({ a: p, c: at.get(p.key)! }));
    let rest = ps;
    if (ps.length >= 2 && ps[0].a.qualifier !== "step" && ps[1].a.qualifier !== "step") {
      const [p0, p1] = ps;
      const y = top(p0.c.row) + H / 2;
      const marriage = chunk.families[p0.a.id]?.partners.find((s) => s.id === p1.a.id)?.level;
      lines.push({ d: `M${p0.c.x + W} ${y}H${p1.c.x}`, level: marriage ?? "probable" });
      const level = weakest(p0.a.level ?? "probable", p1.a.level ?? "probable");
      drawFamily({ x: (p0.c.x + W + p1.c.x) / 2, y }, bus, [{ x: cx, top: childTop, level }, ...extra]);
      extra = [];
      rest = ps.slice(2);
    }
    rest.forEach((p, i) => {
      const level = p.a.level ?? "probable";
      const lower = extra.length ? 0 : (i + 1) * 0.5;
      drawFamily({ x: mid(p.c), y: top(p.c.row) + H }, bus - lower, [
        { x: cx + (extra.length ? 0 : lower), top: childTop, level },
        ...extra,
      ]);
      extra = [];
    });
  };

  const descendants = desc(focus, "f", 0, null, null, []);
  const self = placeDesc(descendants, 0, 0);
  const fcx = mid(self);

  // Brothers and sisters, oldest leftmost, hanging from the parents' line. A
  // step-sibling shares neither parent, so once the parents are drawn they
  // stand apart at the far left, unjoined (their label says how they're related).
  const parentsShown = up.has("f")
    ? (chunk.families[focus]?.parents ?? []).filter((p) => p.qualifier !== "step")
    : [];
  const shares = (s: SiblingCard) =>
    s.qualifier !== "step" ||
    !parentsShown.length ||
    parentsShown.some((p) => chunk.families[p.id]?.children.some((c) => c.id === s.id));
  const ordered = [...siblings.filter((s) => !shares(s)), ...siblings.filter(shares)];
  const unitLeft = Math.min(...cards.filter((c) => c.row === 0).map((c) => c.x));
  const sibDrops = ordered.map((s, i) => {
    const c = put({
      key: `s:${s.id}`,
      id: s.id,
      name: s.name,
      years: s.years,
      x: unitLeft - (ordered.length - i) * (W + GAP) - GAP,
      row: 0,
      role: "sibling",
      label: s.label,
      level: s.level,
    });
    return shares(s) ? { x: mid(c), top: 0, level: s.level } : null;
  });
  placeAnc(
    anc(focus, "f", 0, null, null),
    fcx,
    sibDrops.filter((d) => d !== null)
  );

  // Normalise into view, keeping room on the short side so the person can be centred.
  let minX = Math.min(...cards.map((c) => c.x)) - PAD;
  let maxX = Math.max(...cards.map((c) => c.x + W)) + PAD;
  const lw = fcx - minX;
  const rw = maxX - fcx;
  minX = fcx - Math.max(lw, Math.min(rw, CENTRE_ROOM));
  maxX = fcx + Math.max(rw, Math.min(lw, CENTRE_ROOM));
  const minRow = Math.min(...cards.map((c) => c.row));
  const maxRow = Math.max(...cards.map((c) => c.row));
  const dy = -top(minRow) + PAD;
  for (const c of cards) c.x -= minX;
  const r2 = (n: number) => Math.round(n * 1000) / 1000;
  const shift = (d: string) =>
    d.replace(/([MHV])(-?[\d.]+)(?: (-?[\d.]+))?/g, (_, op: string, a: string, b?: string) => {
      if (op === "M") return `M${r2(+a - minX)} ${r2(+(b ?? 0) + dy)}`;
      if (op === "H") return `H${r2(+a - minX)}`;
      return `V${r2(+a + dy)}`;
    });
  return {
    cards,
    lines: lines.map((l) => ({ ...l, d: shift(l.d) })),
    width: maxX - minX,
    height: (maxRow - minRow) * STEP + H + PAD * 2,
    dy, // each row's top is row * STEP + dy
  };
}

const LINE_ORDER: ShownLevel[] = ["probable", "proven", "possible", "unproven"];

function Chevron({ dir }: { dir: "up" | "down" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3" fill="none">
      <path
        d={dir === "up" ? "M2.5 7.5 6 4l3.5 3.5" : "M2.5 4.5 6 8l3.5-3.5"}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Arrow({
  dir,
  open,
  busy,
  count,
  name,
  onClick,
}: {
  dir: "up" | "down";
  open: boolean;
  busy: boolean;
  count: number;
  name: string;
  onClick: () => void;
}) {
  const what =
    dir === "up"
      ? count === 1
        ? "parent"
        : `${count} parents`
      : count === 1
        ? "child"
        : `${count} children`;
  // Open: the chevron points back toward the card (collapse).
  const shown = open ? (dir === "up" ? "down" : "up") : dir;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      // Not `disabled`: that would drop keyboard focus while a branch loads.
      aria-disabled={busy || undefined}
      aria-label={`${open ? "Hide" : "Show"} ${name}’s ${what}`}
      title={`${open ? "Hide" : "Show"} ${what}`}
      className={`absolute left-2 z-10 flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-full border px-1.5 text-[0.72rem] leading-none tabular-nums shadow-[0_1px_3px_rgba(34,52,58,0.12)] transition-colors ${
        dir === "up" ? "-top-4" : "-bottom-4"
      } ${
        open
          ? "border-[var(--hairline)] bg-[var(--paper)] text-[var(--ink-soft)] hover:border-[var(--river)] hover:text-[var(--river)]"
          : "border-[var(--river)] bg-[var(--paper-raised)] text-[var(--river)] hover:bg-[var(--water)]"
      } ${busy ? "cursor-wait motion-safe:animate-pulse" : "cursor-pointer"}`}
    >
      <Chevron dir={shown} />
      {!open && <span aria-hidden="true">{count}</span>}
    </button>
  );
}

const noSubscribe = () => () => {};

export function ExpandableTree({
  focus,
  initial,
  initialUp,
  initialDown,
  siblings,
}: {
  focus: string;
  initial: TreeChunk;
  initialUp: string[];
  initialDown: string[];
  siblings: SiblingCard[];
}) {
  const [chunk, setChunk] = useState(initial);
  const [up, setUp] = useState(() => new Set(initialUp));
  const [down, setDown] = useState(() => new Set(initialDown));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  // The arrows need JavaScript; the server's HTML is links only.
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const frame = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ key: string; left: number; top: number } | null>(null);
  const pending = useRef(new Map<string, Promise<boolean>>());

  const { cards, lines, width, height, dy } = useMemo(
    () => layout(chunk, focus, up, down, siblings),
    [chunk, focus, up, down, siblings]
  );

  // Keep the card whose arrow was pressed where it was on screen.
  useLayoutEffect(() => {
    const a = anchor.current;
    if (!a || !frame.current) return;
    anchor.current = null;
    const el = frame.current.querySelector<HTMLElement>(`[data-key="${CSS.escape(a.key)}"]`);
    const scroller = frame.current.closest<HTMLElement>("[role=region]");
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (scroller) scroller.scrollLeft += r.left - a.left;
    window.scrollBy(0, r.top - a.top);
  }, [cards]);

  /** Fetch the families of `ids` (each at most once), merging them into the chunk. */
  function load(ids: string[]): Promise<boolean> {
    const known = pending.current;
    const need = [...new Set(ids)].filter((id) => !chunk.families[id] && !known.has(id));
    const waits = [...new Set(ids)].map((id) => known.get(id)).filter((p) => p !== undefined);
    for (let i = 0; i < need.length; i += 24) {
      const batch = need.slice(i, i + 24);
      const job = fetch(`/api/tree?ids=${batch.join(",")}`)
        .then(async (res) => {
          if (!res.ok) throw new Error(String(res.status));
          const data = (await res.json()) as TreeChunk;
          setChunk((c) => ({
            people: { ...c.people, ...data.people },
            families: { ...c.families, ...data.families },
          }));
          return true;
        })
        .catch(() => {
          for (const id of batch) known.delete(id); // let a later press retry
          return false;
        });
      for (const id of batch) known.set(id, job);
      waits.push(job);
    }
    return Promise.all(waits).then((oks) => oks.every(Boolean));
  }

  async function toggle(dir: "up" | "down", key: string, id: string) {
    if (busy) return;
    const el = frame.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    const r = el?.getBoundingClientRect();
    if (r) anchor.current = { key, left: r.left, top: r.top };
    const set = dir === "up" ? up : down;
    const setSet = dir === "up" ? setUp : setDown;
    const who = chunk.people[id]?.name ?? "";
    const what = dir === "up" ? "parents" : "children";
    if (set.has(key)) {
      setSet((s) => {
        const n = new Set(s);
        for (const k of s) if (k === key || k.startsWith(key + (dir === "up" ? "/" : ">"))) n.delete(k);
        return n;
      });
      setStatus(`Hid ${who}’s ${what}.`);
      return;
    }
    setError(null);
    setBusy(key);
    const ok = await load([id]);
    setBusy(null);
    if (!ok) {
      anchor.current = null;
      setError("That branch couldn’t be loaded. Please try again.");
      return;
    }
    setSet((s) => new Set(s).add(key));
    setStatus(`Showing ${who}’s ${what}.`);
  }

  // Quietly fetch the next generation of whatever is on screen, so the next arrow is instant.
  useLayoutEffect(() => {
    const next = cards
      .filter((c) => (c.upKey && !up.has(c.upKey)) || (c.downKey && !down.has(c.downKey)))
      .map((c) => c.id)
      .filter((id) => !chunk.families[id] && !pending.current.has(id));
    if (!next.length) return;
    const t = setTimeout(() => void load(next.slice(0, 48)), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards]);

  const rows = [...new Set(cards.map((c) => c.row))].sort((a, b) => a - b);
  const focusName = chunk.people[focus]?.name ?? "";

  return (
    <div ref={frame}>
      <div className="relative mx-auto" style={{ width: `${width}rem`, height: `${height}rem` }}>
        <svg
          aria-hidden="true"
          focusable="false"
          className="absolute inset-0"
          width={`${width}rem`}
          height={`${height}rem`}
          viewBox={`0 0 ${width} ${height}`}
          fill="none"
        >
          {LINE_ORDER.flatMap((level) =>
            lines
              .filter((l) => l.level === level)
              .map((l, i) => {
                const s = LINE_STYLE[level];
                return (
                  <path
                    key={`${level}${i}`}
                    d={l.d}
                    stroke={s.stroke}
                    strokeOpacity={s.opacity}
                    strokeWidth={s.width}
                    strokeDasharray={s.dash}
                    strokeLinecap={level === "unproven" ? "round" : undefined}
                    strokeLinejoin="round"
                  />
                );
              })
          )}
        </svg>
        {rows.map((row) => (
          <ul key={row} aria-label={rowTitle(row, focusName)} className="m-0 list-none p-0">
            {cards
              .filter((c) => c.row === row)
              .sort((a, b) => a.x - b.x)
              .map((c) => {
                const p = chunk.people[c.id];
                const style = {
                  left: `${c.x}rem`,
                  top: `${c.row * STEP + dy}rem`,
                  width: `${W}rem`,
                  height: `${H}rem`,
                };
                const isFocus = c.role === "focus";
                const body = (
                  <>
                    <span
                      title={c.label.length > 15 ? c.label : undefined}
                      className={`eyebrow block truncate ${isFocus ? "eyebrow-bronze" : ""} ${
                        c.label.length > 18
                          ? "!text-[0.6rem] !tracking-[0.02em]"
                          : c.label.length > 15
                            ? "!text-[0.66rem] !tracking-[0.03em]"
                            : "!text-[0.66rem]"
                      }`}
                    >
                      {c.label}
                    </span>
                    <span
                      className={`display line-clamp-2 leading-tight ${isFocus ? "text-[1.05rem]" : "text-[1rem] text-[var(--ink)]"}`}
                    >
                      {c.name}
                    </span>
                    {c.years && (
                      <span className="display block truncate pt-0.5 text-[0.85rem] italic text-[var(--ink-soft)]">
                        {c.years}
                      </span>
                    )}
                  </>
                );
                return (
                  <li key={c.key} data-key={c.key} className="absolute" style={style}>
                    {isFocus ? (
                      <div
                        aria-current="page"
                        data-tree-focus
                        className="flex h-full flex-col justify-center rounded-md border-2 border-[var(--river)] bg-[var(--water)] px-3 py-2 shadow-[0_6px_20px_rgba(34,52,58,0.10)]"
                      >
                        {body}
                      </div>
                    ) : (
                      <Link
                        href={`/person/${c.id}`}
                        className={`relative flex h-full flex-col justify-center rounded-md border bg-[var(--paper-raised)] px-3 py-2 text-left no-underline transition-colors hover:border-[var(--river)] hover:bg-[var(--water)]/40 ${
                          c.level === "possible"
                            ? "border-dashed border-[var(--violet)]"
                            : c.level === "unproven"
                              ? "border-dotted border-[var(--violet)]"
                              : "border-[var(--hairline)]"
                        }`}
                      >
                        {body}
                        {c.level && <ProofBadge level={c.level} className="absolute -top-2.5 right-1.5" />}
                      </Link>
                    )}
                    {hydrated && c.upKey && p && (
                      <Arrow
                        dir="up"
                        open={up.has(c.upKey)}
                        busy={busy === c.upKey}
                        count={p.parentCount}
                        name={p.name}
                        onClick={() => void toggle("up", c.upKey!, c.id)}
                      />
                    )}
                    {hydrated && c.downKey && p && (
                      <Arrow
                        dir="down"
                        open={down.has(c.downKey)}
                        busy={busy === c.downKey}
                        count={p.childCount}
                        name={p.name}
                        onClick={() => void toggle("down", c.downKey!, c.id)}
                      />
                    )}
                  </li>
                );
              })}
          </ul>
        ))}
      </div>
      <p role="status" className="sr-only">
        {status}
      </p>
      {error && (
        <p role="alert" className="pt-2 text-center text-[0.92rem] text-[var(--violet)]">
          {error}
        </p>
      )}
    </div>
  );
}

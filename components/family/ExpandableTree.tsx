"use client";

import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Qualifier, ShownLevel, TreeCard, TreeChunk } from "@/lib/family";
import { LINE_STYLE, ProofBadge } from "@/components/family/ProofBadge";

/**
 * The family diagram as an expandable tree, centred on one person. Ancestors
 * open upward and descendants downward, one generation per arrow, loaded from
 * /api/tree as the reader asks for them, so even the city's largest connected
 * family (tens of thousands of people) is only ever drawn a branch at a time.
 * Selecting a name re-centres the tree on that person's own page.
 *
 * Without JavaScript the first three generations still render as links; the
 * arrows simply do nothing. Every card carries its link's proof level, and
 * possible or unproven links are drawn dashed in violet.
 */

// Geometry, in rem (so the Display panel's larger text scales the drawing).
const W = 10.5; // card width
const H = 5.75; // card height
const GAP = 1; // between unrelated cards
const PAIR = 2.25; // between a couple
const ROW_GAP = 4.25; // between generations (room for the arrows)
const PAD = 1.5;
const STEP = H + ROW_GAP;

export interface SiblingCard {
  id: string;
  name: string;
  years: string | null;
  label: string;
  level: ShownLevel;
}

type Sex = TreeCard["sex"];
type Role = "focus" | "ancestor" | "descendant" | "partner" | "sibling";

interface Placed {
  key: string;
  id: string;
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
const pick = (sex: Sex, m: string, f: string, any: string) =>
  sex === "M" ? m : sex === "F" ? f : any;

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
  groups: { partner: string | null; kids: Desc[] }[];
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

  const desc = (id: string, key: string, depth: number, level: ShownLevel | null, q: Qualifier | null): Desc => {
    const fam = chunk.families[id];
    const open = down.has(key) && !!fam;
    const ps = (open || depth === 0) && fam ? fam.partners.filter((p) => person(p.id)) : [];
    const partners = ps.map((p, i) => ({ ...p, side: (i === 1 ? "L" : "R") as "L" | "R" }));
    const groups: Desc["groups"] = [];
    if (open && fam) {
      const order = [ps[1]?.id, null, ps[0]?.id, ...ps.slice(2).map((p) => p.id)].filter(
        (x) => x !== undefined
      ) as (string | null)[];
      const known = new Set(ps.map((p) => p.id));
      for (const partner of order) {
        const kids = fam.children
          .filter((c) => person(c.id) && !onPath(key, c.id))
          .filter((c) => (c.otherParent && known.has(c.otherParent) ? c.otherParent : null) === partner)
          .map((c) => desc(c.id, `${key}>${c.id}`, depth + 1, c.level, c.qualifier));
        if (kids.length) groups.push({ partner, kids });
      }
    }
    return { key, id, depth, level, qualifier: q, partners, groups };
  };

  // --- widths (tidy-tree: a subtree is as wide as its widest generation) ---
  const ancW = (a: Anc): number =>
    a.parents.length
      ? Math.max(W, a.parents.reduce((s, p) => s + ancW(p), 0) + PAIR * (a.parents.length - 1))
      : W;
  const unitW = (d: Desc) => W * (1 + d.partners.length) + PAIR * d.partners.length;
  const kidsW = (d: Desc): number => {
    const all = d.groups.flatMap((g) => g.kids);
    if (!all.length) return 0;
    return (
      all.reduce((s, k) => s + descW(k), 0) +
      GAP * (all.length - 1) +
      GAP * Math.max(0, d.groups.length - 1)
    );
  };
  const descW = (d: Desc): number => Math.max(unitW(d), kidsW(d));

  // --- placement -----------------------------------------------------------
  const at = new Map<string, Placed>();
  const put = (p: Placed) => {
    cards.push(p);
    at.set(p.key, p);
    return p;
  };
  const mid = (p: Placed) => p.x + W / 2;
  const top = (row: number) => row * STEP; // relative; normalised at the end

  /** Where a child's line starts: the couple's join, or the single parent's foot. */
  const stems = new Map<string, { x: number; y: number; level: ShownLevel }>();

  const placeAnc = (a: Anc, cx: number) => {
    if (a.depth > 0) {
      const card = person(a.id);
      put({
        key: a.key,
        id: a.id,
        x: cx - W / 2,
        row: -a.depth,
        role: "ancestor",
        label: ancestorLabel(a.depth, card?.sex ?? null, a.qualifier),
        level: a.level,
        upKey: card && card.parentCount > 0 ? a.key : undefined,
      });
    }
    if (!a.parents.length) return;
    const total = a.parents.reduce((s, p) => s + ancW(p), 0) + PAIR * (a.parents.length - 1);
    let x = cx - total / 2;
    for (const p of a.parents) {
      const w = ancW(p);
      placeAnc(p, x + w / 2);
      x += w + PAIR;
    }
    // Lines from the parents down to this person.
    const ps = a.parents.map((p) => ({ a: p, c: at.get(p.key)! }));
    const childTop = top(-a.depth);
    const bus = childTop - ROW_GAP / 2;
    let rest = ps;
    if (ps.length >= 2 && ps[0].a.qualifier !== "step" && ps[1].a.qualifier !== "step") {
      const [p0, p1] = ps;
      const y = top(p0.c.row) + H / 2;
      const marriage = chunk.families[p0.a.id]?.partners.find((s) => s.id === p1.a.id)?.level;
      lines.push({ d: `M${p0.c.x + W} ${y}H${p1.c.x}`, level: marriage ?? "probable" });
      const sx = (p0.c.x + W + p1.c.x) / 2;
      const level = weakest(p0.a.level ?? "probable", p1.a.level ?? "probable");
      stems.set(a.key, { x: sx, y, level });
      lines.push({ d: `M${sx} ${y}V${bus}H${cx}V${childTop}`, level });
      rest = ps.slice(2);
    }
    rest.forEach((p, i) => {
      const off = (i + 1) * 0.5;
      const level = p.a.level ?? "probable";
      if (!stems.has(a.key)) stems.set(a.key, { x: mid(p.c), y: top(p.c.row) + H, level });
      lines.push({
        d: `M${mid(p.c)} ${top(p.c.row) + H}V${bus - off * 0.6}H${cx + off}V${childTop}`,
        level,
      });
    });
  };

  const placeDesc = (d: Desc, cx: number, row: number): Placed => {
    const card = person(d.id);
    const uw = unitW(d);
    let x = cx - uw / 2;
    const left = d.partners.filter((p) => p.side === "L");
    const right = d.partners.filter((p) => p.side === "R");
    const placedPartners = new Map<string, Placed>();
    const partnerCard = (p: Desc["partners"][number], px: number) => {
      const pc = person(p.id);
      const placed = put({
        key: `${d.key}+${p.id}`,
        id: p.id,
        x: px,
        row,
        role: "partner",
        label: partnerLabel(d.depth, pc?.sex ?? null, p.level, p.qualifier),
        level: p.level,
      });
      placedPartners.set(p.id, placed);
    };
    for (const p of left) {
      partnerCard(p, x);
      x += W + PAIR;
    }
    const self = put({
      key: d.key,
      id: d.id,
      x,
      row,
      role: d.depth === 0 ? "focus" : "descendant",
      label: d.depth === 0 ? "This page" : descendantLabel(d.depth, card?.sex ?? null, d.qualifier),
      level: d.level,
      upKey: d.depth === 0 && card && card.parentCount > 0 ? "f" : undefined,
      downKey: card && card.childCount > 0 ? d.key : undefined,
    });
    x += W + PAIR;
    for (const p of right) {
      partnerCard(p, x);
      x += W + PAIR;
    }

    // Couple lines: neighbours joined directly, partners further out by a bracket below.
    const y = top(row) + H / 2;
    const join = new Map<string, { x: number; y: number }>();
    d.partners.forEach((p) => {
      const pc = placedPartners.get(p.id)!;
      const level = p.level ?? "probable";
      const adjacent = Math.abs(pc.x - self.x) < W + PAIR + 0.01;
      if (adjacent) {
        const [l, r] = pc.x < self.x ? [pc, self] : [self, pc];
        lines.push({ d: `M${l.x + W} ${y}H${r.x}`, level });
        join.set(p.id, { x: (l.x + W + r.x) / 2, y });
      } else {
        const yb = top(row) + H + 0.6;
        lines.push({ d: `M${self.x + W - 1.5} ${top(row) + H}V${yb}H${mid(pc)}V${top(row) + H}`, level });
        join.set(p.id, { x: mid(pc), y: top(row) + H });
      }
    });

    // Children, grouped by their other parent, centred below the couple(s).
    const kw = kidsW(d);
    let kx = cx - kw / 2;
    const childTop = top(row + 1);
    d.groups.forEach((g, gi) => {
      const from = (g.partner && join.get(g.partner)) || { x: mid(self) - 1.2, y: top(row) + H };
      const bus = childTop - ROW_GAP / 2 + (gi - (d.groups.length - 1) / 2) * 0.55;
      for (const k of g.kids) {
        const w = descW(k);
        const kc = placeDesc(k, kx + w / 2, row + 1);
        lines.push({
          d: `M${from.x} ${from.y}V${bus}H${mid(kc)}V${childTop}`,
          level: k.level ?? "probable",
        });
        kx += w + GAP;
      }
      kx += GAP;
    });
    return self;
  };

  const ancestors = anc(focus, "f", 0, null, null);
  const descendants = desc(focus, "f", 0, null, null);
  const self = placeDesc(descendants, 0, 0);
  const fcx = mid(self);
  placeAnc(ancestors, fcx);

  // Brothers and sisters, oldest leftmost, hanging from the parents' line.
  const unitLeft = Math.min(...cards.filter((c) => c.row === 0).map((c) => c.x));
  const stem = stems.get("f");
  siblings.forEach((s, i) => {
    const x = unitLeft - (siblings.length - i) * (W + GAP) - GAP;
    const c = put({ key: `s:${s.id}`, id: s.id, x, row: 0, role: "sibling", label: s.label, level: s.level });
    if (stem) {
      lines.push({ d: `M${stem.x} ${stem.y}V${-ROW_GAP / 2}H${mid(c)}V0`, level: s.level });
    } else {
      lines.push({ d: `M${mid(c)} 0V-0.9H${fcx}V0`, level: s.level });
    }
  });

  // Normalise into view.
  const minX = Math.min(...cards.map((c) => c.x)) - PAD;
  const maxX = Math.max(...cards.map((c) => c.x + W)) + PAD;
  const minRow = Math.min(...cards.map((c) => c.row));
  const maxRow = Math.max(...cards.map((c) => c.row));
  const dy = -top(minRow) + PAD;
  for (const c of cards) c.x -= minX;
  const shift = (d: string) =>
    d.replace(/([MHV])(-?[\d.]+)(?: (-?[\d.]+))?/g, (_, op: string, a: string, b?: string) => {
      if (op === "M") return `M${+a - minX} ${+(b ?? 0) + dy}`;
      if (op === "H") return `H${+a - minX}`;
      return `V${+a + dy}`;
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
  const what = dir === "up" ? (count === 1 ? "parent" : "parents") : count === 1 ? "child" : "children";
  // Open: the chevron points back toward the card (collapse).
  const shown = open ? (dir === "up" ? "down" : "up") : dir;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-label={`${open ? "Hide" : "Show"} ${name}’s ${what}`}
      title={`${open ? "Hide" : "Show"} ${what}`}
      disabled={busy}
      className={`absolute left-2 z-10 flex h-6 items-center gap-0.5 rounded-full border px-1.5 text-[0.7rem] leading-none transition-colors ${
        dir === "up" ? "-top-3" : "-bottom-3"
      } ${
        open
          ? "border-[var(--hairline)] bg-[var(--paper)] text-[var(--ink-soft)] hover:border-[var(--river)]"
          : "border-[var(--river)] bg-[var(--paper-raised)] text-[var(--river)] hover:bg-[var(--water)]"
      } ${busy ? "animate-pulse" : ""}`}
    >
      <Chevron dir={shown} />
      {!open && <span aria-hidden="true">{count}</span>}
    </button>
  );
}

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
  const frame = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ key: string; left: number; top: number } | null>(null);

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

  async function load(ids: string[]): Promise<boolean> {
    const need = [...new Set(ids)].filter((id) => !chunk.families[id]).slice(0, 24);
    if (!need.length) return true;
    try {
      const res = await fetch(`/api/tree?ids=${need.join(",")}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as TreeChunk;
      setChunk((c) => ({
        people: { ...c.people, ...data.people },
        families: { ...c.families, ...data.families },
      }));
      return true;
    } catch {
      return false;
    }
  }

  async function toggle(dir: "up" | "down", key: string, id: string) {
    const el = frame.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    const r = el?.getBoundingClientRect();
    if (r) anchor.current = { key, left: r.left, top: r.top };
    const set = dir === "up" ? up : down;
    const setSet = dir === "up" ? setUp : setDown;
    if (set.has(key)) {
      setSet((s) => {
        const n = new Set(s);
        for (const k of s) if (k === key || k.startsWith(key + (dir === "up" ? "/" : ">"))) n.delete(k);
        return n;
      });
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
  }

  // Quietly fetch the next generation of whatever is on screen, so the next arrow is instant.
  useLayoutEffect(() => {
    const next = cards
      .filter(
        (c) =>
          (c.upKey && !up.has(c.upKey)) || (c.downKey && !down.has(c.downKey))
      )
      .map((c) => c.id)
      .filter((id) => !chunk.families[id]);
    if (!next.length) return;
    const t = setTimeout(() => void load(next), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards]);

  const name = (id: string) => chunk.people[id]?.name ?? "";
  const rows = [...new Set(cards.map((c) => c.row))].sort((a, b) => a - b);
  const focusName = name(focus);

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
                      className={`eyebrow block truncate !text-[0.66rem] ${isFocus ? "eyebrow-bronze" : ""}`}
                    >
                      {c.label}
                    </span>
                    <span
                      className={`display line-clamp-2 leading-tight ${isFocus ? "text-[1.05rem]" : "text-[1rem] text-[var(--ink)]"}`}
                    >
                      {p?.name}
                    </span>
                    {p?.years && (
                      <span className="display block truncate pt-0.5 text-[0.85rem] italic text-[var(--ink-soft)]">
                        {p.years}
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
                        {c.level && <ProofBadge level={c.level} className="absolute -top-2.5 right-2" />}
                      </Link>
                    )}
                    {c.upKey && p && (
                      <Arrow
                        dir="up"
                        open={up.has(c.upKey)}
                        busy={busy === c.upKey}
                        count={p.parentCount}
                        name={p.name}
                        onClick={() => void toggle("up", c.upKey!, c.id)}
                      />
                    )}
                    {c.downKey && p && (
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
      {error && (
        <p role="alert" className="pt-2 text-center text-[0.92rem] text-[var(--violet)]">
          {error}
        </p>
      )}
    </div>
  );
}

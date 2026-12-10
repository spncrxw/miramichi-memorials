import Link from "next/link";
import type { FamilyLink, FamilyView, Relation, Relative, ShownLevel } from "@/lib/family";
import { GROUP_TITLES, lifeYears, relationLabel } from "@/components/family/format";
import { LINE_STYLE, ProofBadge } from "@/components/family/ProofBadge";
import { TreeScroller } from "@/components/family/TreeScroller";

/**
 * The family diagram, centred on one person: grandparents and parents above,
 * siblings and spouses alongside, children and grandchildren below.
 *
 * Server-rendered: every node is an ordinary link laid out with absolute
 * positions in rem (so the Display panel's larger text scales the whole
 * drawing), over an SVG layer of connecting lines. Each generation is a list,
 * so a screen reader hears "Parents, list, 2 items — Father, Donald…".
 * Every node is labelled with its proof level; possible and unproven links
 * are dashed, in violet. Disproven links never reach the view.
 */

// Geometry, in rem.
const W = 10.5; // node width
const H = 5.75; // node height
const GAP = 1; // between unrelated nodes
const PAIR = 2.25; // between a couple (room for the line between them)
const ROW_GAP = 3.75; // between generations
const PAD = 1; // around the drawing

interface Node {
  id: string;
  rel: Relative | null; // null for the person at the centre
  row: number; // -2 … 2
  x: number; // left edge
}

interface Placed extends Node {
  y: number; // top edge
}

const ROW_ORDER: { row: number; relation: Relation | null }[] = [
  { row: -2, relation: "grandparent" },
  { row: -1, relation: "parent" },
  { row: 0, relation: null },
  { row: 1, relation: "child" },
  { row: 2, relation: "grandchild" },
];

/** Past this, grandchildren stay in the lists below rather than the drawing. */
const MAX_DRAWN_GRANDCHILDREN = 40;

function drawGrandchildren(view: FamilyView): boolean {
  return view.grandchildren.length <= MAX_DRAWN_GRANDCHILDREN;
}

function span(n: number, gap: number): number {
  return n > 0 ? n * W + (n - 1) * gap : 0;
}

function layout(view: FamilyView): { nodes: Placed[]; width: number; height: number } {
  const nodes: Node[] = [];
  const parentLinks = view.links.filter((l) => l.type === "parent");
  const isParentOf = (a: string, b: string) => parentLinks.some((l) => l.from === a && l.to === b);

  // Row 0: siblings · [second spouse] · person · [first spouse] · [others]
  const leftSpouse = view.spouses[1] ?? null;
  const rightSpouses = view.spouses.filter((_, i) => i !== 1);
  let x = 0;
  for (const s of view.siblings) {
    nodes.push({ id: s.person.id, rel: s, row: 0, x });
    x += W + GAP;
  }
  if (view.siblings.length) x += GAP;
  if (leftSpouse) {
    nodes.push({ id: leftSpouse.person.id, rel: leftSpouse, row: 0, x });
    x += W + PAIR;
  }
  const centreX = x;
  nodes.push({ id: view.person.id, rel: null, row: 0, x });
  x += W + PAIR;
  rightSpouses.forEach((s) => {
    nodes.push({ id: s.person.id, rel: s, row: 0, x });
    x += W + GAP;
  });
  const centre = centreX + W / 2;

  // Rows -1 and -2: each parent with their own parents centred above them.
  const gpOf = (pid: string) => view.grandparents.filter((g) => g.via === pid);
  const parentWidths = view.parents.map((p) => Math.max(W, span(gpOf(p.person.id).length, PAIR)));
  const parentsSpan = parentWidths.reduce((a, b) => a + b, 0) + Math.max(0, view.parents.length - 1) * PAIR;
  x = centre - parentsSpan / 2;
  view.parents.forEach((p, i) => {
    const w = parentWidths[i];
    const mid = x + w / 2;
    nodes.push({ id: p.person.id, rel: p, row: -1, x: mid - W / 2 });
    const gps = gpOf(p.person.id);
    let gx = mid - span(gps.length, PAIR) / 2;
    for (const g of gps) {
      nodes.push({ id: g.person.id, rel: g, row: -2, x: gx });
      gx += W + PAIR;
    }
    x += w + PAIR;
  });

  // Rows 1 and 2: children grouped by their other parent (so each couple's
  // lines stay together), each with their children centred below.
  const spouseSlot = (cid: string): number => {
    if (leftSpouse && isParentOf(leftSpouse.person.id, cid)) return 0;
    const i = rightSpouses.findIndex((s) => isParentOf(s.person.id, cid));
    return i === -1 ? 1 : 2 + i;
  };
  const children = view.children
    .map((c, i) => ({ c, i, slot: spouseSlot(c.person.id) }))
    .sort((a, b) => a.slot - b.slot || a.i - b.i)
    .map((e) => e.c);
  const gcOf = (cid: string) =>
    drawGrandchildren(view) ? view.grandchildren.filter((g) => g.via === cid) : [];
  const childWidths = children.map((c) => Math.max(W, span(gcOf(c.person.id).length, GAP)));
  const childrenSpan = childWidths.reduce((a, b) => a + b, 0) + Math.max(0, children.length - 1) * GAP * 1.5;
  x = centre - childrenSpan / 2;
  children.forEach((c, i) => {
    const w = childWidths[i];
    const mid = x + w / 2;
    nodes.push({ id: c.person.id, rel: c, row: 1, x: mid - W / 2 });
    const gcs = gcOf(c.person.id);
    let gx = mid - span(gcs.length, GAP) / 2;
    for (const g of gcs) {
      nodes.push({ id: g.person.id, rel: g, row: 2, x: gx });
      gx += W + GAP;
    }
    x += w + GAP * 1.5;
  });

  // Normalise: rows present top to bottom, everything shifted into view.
  const rows = [...new Set(nodes.map((n) => n.row))].sort((a, b) => a - b);
  const minX = Math.min(...nodes.map((n) => n.x));
  const maxX = Math.max(...nodes.map((n) => n.x + W));
  const placed = nodes.map((n) => ({
    ...n,
    x: n.x - minX + PAD,
    y: PAD + 0.5 + rows.indexOf(n.row) * (H + ROW_GAP),
  }));
  return {
    nodes: placed,
    width: maxX - minX + PAD * 2,
    height: PAD * 2 + 0.5 + rows.length * H + (rows.length - 1) * ROW_GAP,
  };
}

interface Line {
  d: string;
  level: ShownLevel;
}

function connectors(nodes: Placed[], links: FamilyLink[], centreId: string): Line[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const lines: Line[] = [];
  const rowNodes = (row: number) =>
    nodes.filter((n) => n.row === row).sort((a, b) => a.x - b.x);
  const linkBetween = (a: string, b: string, type: FamilyLink["type"]) =>
    links.find(
      (l) => l.type === type && ((l.from === a && l.to === b) || (l.from === b && l.to === a))
    );
  const parentsIn = (child: Placed) =>
    links
      .filter((l) => l.type === "parent" && l.to === child.id)
      .map((l) => ({ node: byId.get(l.from), link: l }))
      .filter(
        (p): p is { node: Placed; link: FamilyLink } => !!p.node && p.node.row === child.row - 1
      );

  // Couples: neighbours in a row joined by marriage or by a shared child.
  const couples = new Map<string, { midX: number; y: number }>();
  for (const row of [-2, -1, 0, 1, 2]) {
    const ns = rowNodes(row);
    for (let i = 0; i + 1 < ns.length; i++) {
      const [a, b] = [ns[i], ns[i + 1]];
      const marriage = linkBetween(a.id, b.id, "spouse");
      // Without a recorded marriage, two birth parents of the same child
      // still read as a couple — unless either is married to someone else here.
      const birthParent = (pid: string, cid: string) =>
        links.some(
          (l) => l.type === "parent" && l.from === pid && l.to === cid && l.qualifier !== "step"
        );
      const marriedElsewhere = (pid: string) =>
        ns.some((o) => o.id !== a.id && o.id !== b.id && linkBetween(pid, o.id, "spouse"));
      const sharedChild =
        !marriedElsewhere(a.id) &&
        !marriedElsewhere(b.id) &&
        nodes.some((c) => c.row === row + 1 && birthParent(a.id, c.id) && birthParent(b.id, c.id));
      if (!marriage && !sharedChild) continue;
      const y = a.y + H / 2;
      lines.push({
        d: `M${a.x + W} ${y}H${b.x}`,
        // Two birth parents with no recorded marriage: as sure as their links to the child.
        level: marriage?.level ?? "probable",
      });
      couples.set(`${a.id}|${b.id}`, { midX: (a.x + W + b.x) / 2, y });
      couples.set(`${b.id}|${a.id}`, { midX: (a.x + W + b.x) / 2, y });
    }
  }

  // Spouses of the centre person who aren't beside them: a bracket below.
  const centre = byId.get(centreId);
  if (centre) {
    for (const n of rowNodes(0)) {
      if (n.id === centre.id || couples.has(`${centre.id}|${n.id}`)) continue;
      const l = linkBetween(centre.id, n.id, "spouse");
      if (!l) continue;
      const yb = centre.y + H + 0.6;
      lines.push({
        d: `M${centre.x + W - 1.5} ${centre.y + H}V${yb}H${n.x + W / 2}V${n.y + H}`,
        level: l.level,
      });
    }
  }

  // Parent → child: from the couple's line when both parents are shown side
  // by side, otherwise from each parent. Buses are staggered per drop point
  // so different families' lines don't merge.
  const dropIndex = new Map<string, number>();
  for (const child of nodes) {
    const ps = parentsIn(child);
    if (ps.length === 0) continue;
    const busBase = child.y - ROW_GAP / 2;
    const drops: { x: number; y: number; level: ShownLevel; key: string }[] = [];
    // One line from a couple's join when two of the parents are a couple
    // (birth parents first); any other parent (a step-parent) gets its own.
    let rest = ps;
    outer: for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const [a, b] = [ps[i], ps[j]];
        const pair = couples.get(`${a.node.id}|${b.node.id}`);
        if (!pair || a.link.level !== b.link.level) continue;
        if ((a.link.qualifier === "step") !== (b.link.qualifier === "step")) continue;
        drops.push({ x: pair.midX, y: pair.y, level: a.link.level, key: `${pair.midX}` });
        rest = ps.filter((_, k) => k !== i && k !== j);
        break outer;
      }
    }
    for (const p of rest) {
      drops.push({
        x: p.node.x + W / 2,
        y: p.node.y + H,
        level: p.link.level,
        key: `${p.node.x}`,
      });
    }
    for (const drop of drops) {
      const rowKey = `${child.row}:${drop.key}`;
      if (!dropIndex.has(rowKey)) {
        const sameRow = [...dropIndex.keys()].filter((k) => k.startsWith(`${child.row}:`)).length;
        dropIndex.set(rowKey, sameRow);
      }
      const k = dropIndex.get(rowKey) ?? 0;
      const bus = busBase + ((k % 3) - 1) * 0.85;
      const cx = child.x + W / 2;
      lines.push({
        d: `M${drop.x} ${drop.y}V${bus}H${cx}V${child.y}`,
        level: drop.level,
      });
    }
  }

  // Siblings with no parent shown: a bracket over the row to the person.
  if (centre) {
    for (const n of rowNodes(0)) {
      if (n.rel?.relation !== "sibling" || parentsIn(n).length > 0) continue;
      const yb = n.y - 0.9;
      lines.push({
        d: `M${n.x + W / 2} ${n.y}V${yb}H${centre.x + W / 2}V${centre.y}`,
        level: n.rel.level,
      });
    }
  }
  return lines;
}

const LINE_ORDER: ShownLevel[] = ["probable", "proven", "possible", "unproven"];

function NodeBox({ node }: { node: Placed }) {
  const style = {
    left: `${node.x}rem`,
    top: `${node.y}rem`,
    width: `${W}rem`,
    height: `${H}rem`,
  };
  const r = node.rel;
  if (!r) return null;
  const years = lifeYears(r.person);
  return (
    <li className="absolute" style={style}>
      <Link
        href={`/person/${r.person.id}`}
        className={`relative flex h-full flex-col justify-center rounded-md border bg-[var(--paper-raised)] px-3 py-2 text-left no-underline transition-colors hover:border-[var(--river)] hover:bg-[var(--water)]/40 ${
          r.level === "possible"
            ? "border-dashed border-[var(--violet)]"
            : r.level === "unproven"
              ? "border-dotted border-[var(--violet)]"
              : "border-[var(--hairline)]"
        }`}
      >
        <span className="eyebrow block truncate !text-[0.66rem]">{relationLabel(r)}</span>
        <span className="display line-clamp-2 text-[1rem] leading-tight text-[var(--ink)]">
          {r.person.display_name}
        </span>
        {years && (
          <span className="display block truncate pt-0.5 text-[0.85rem] italic text-[var(--ink-soft)]">
            {years}
          </span>
        )}
        <ProofBadge level={r.level} className="absolute -top-2.5 right-2" />
      </Link>
    </li>
  );
}

function CentreBox({ node, view }: { node: Placed; view: FamilyView }) {
  const years = lifeYears(view.person);
  return (
    <li
      className="absolute"
      style={{ left: `${node.x}rem`, top: `${node.y}rem`, width: `${W}rem`, height: `${H}rem` }}
    >
      <div
        aria-current="page"
        data-tree-focus
        className="flex h-full flex-col justify-center rounded-md border-2 border-[var(--river)] bg-[var(--water)] px-3 py-2 shadow-[0_6px_20px_rgba(34,52,58,0.10)]"
      >
        <span className="eyebrow eyebrow-bronze block truncate !text-[0.66rem]">
          This page
        </span>
        <span className="display line-clamp-2 text-[1.05rem] leading-tight">
          {view.person.display_name}
        </span>
        {years && (
          <span className="display block truncate pt-0.5 text-[0.85rem] italic text-[var(--ink-soft)]">
            {years}
          </span>
        )}
      </div>
    </li>
  );
}

export function FamilyTree({ view }: { view: FamilyView }) {
  const { nodes, width, height } = layout(view);
  const lines = connectors(nodes, view.links, view.person.id);
  const relativesShown = nodes.length > 1;

  return (
    <figure aria-labelledby="tree-caption" className="m-0">
      <figcaption id="tree-caption" className="sr-only">
        Family tree diagram for {view.person.display_name}, by generation.
        {relativesShown ? "" : " No relatives are linked yet."}
      </figcaption>
      <TreeScroller label={`Family tree of ${view.person.display_name}`}>
        <div
          className="relative mx-auto"
          style={{ width: `${width}rem`, height: `${height}rem` }}
        >
          <svg
            aria-hidden="true"
            focusable="false"
            className="absolute inset-0"
            width={`${width}rem`}
            height={`${height}rem`}
            viewBox={`0 0 ${width} ${height}`}
            fill="none"
          >
            {/* weakest links drawn last, so a shared line never hides them */}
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
          {ROW_ORDER.map(({ row, relation }) => {
            const inRow = nodes.filter((n) => n.row === row);
            if (inRow.length === 0) return null;
            const label =
              relation === null
                ? `${view.person.display_name}, with brothers, sisters and spouses`
                : GROUP_TITLES[relation];
            return (
              <ul key={row} aria-label={label} className="m-0 list-none p-0">
                {inRow.map((n) =>
                  n.rel ? (
                    <NodeBox key={n.id} node={n} />
                  ) : (
                    <CentreBox key={n.id} node={n} view={view} />
                  )
                )}
              </ul>
            );
          })}
        </div>
      </TreeScroller>
      {!drawGrandchildren(view) && (
        <p className="pt-2 text-center text-[0.92rem] text-[var(--ink-soft)]">
          All {view.grandchildren.length} grandchildren are listed below.
        </p>
      )}
    </figure>
  );
}

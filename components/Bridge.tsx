/**
 * The Centennial Bridge — the steel cantilever truss that carries Route 11
 * over the Miramichi, drawn as a single-weight line engraving and generated
 * from its real structural logic:
 *
 *  - the deck climbs on a gentle grade from both banks to clear the channel
 *  - the under-deck truss is haunched: deepest over the two main piers
 *  - a polygonal camelback truss rises over the main span
 *  - paired concrete piers march across the river
 *
 * Every stroke draws itself on load, west bank to east.
 */

const W = 720;
const CENTER = W / 2;
const WATER_Y = 124;

/** Deck elevation: symmetric grade rising to the main span. */
const DECK_PTS: [number, number][] = [
  [8, 86], [90, 81], [180, 74], [270, 66], [330, 63], [390, 63],
  [450, 66], [540, 74], [630, 81], [712, 86],
];

function deckY(x: number): number {
  for (let i = 1; i < DECK_PTS.length; i++) {
    const [x0, y0] = DECK_PTS[i - 1];
    const [x1, y1] = DECK_PTS[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return DECK_PTS[DECK_PTS.length - 1][1];
}

/** Truss depth below deck: shallow on approaches, haunched at the main piers. */
function trussDepth(x: number): number {
  const haunch = (px: number) => 15 * Math.exp(-(((x - px) / 46) ** 2));
  return 7.5 + haunch(270) + haunch(450);
}

const APPROACH_PIERS = [90, 180, 540, 630];
const MAIN_PIERS = [270, 450];

/** Camelback top chord over the main span (polygonal, not a smooth arch). */
const TOP_CHORD: [number, number][] = [
  [270, deckY(270)], [296, 42], [322, 32.5], [360, 30],
  [398, 32.5], [424, 42], [450, deckY(450)],
];

function polyline(pts: [number, number][]): string {
  return pts
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");
}

function buildParts(): { d: string; delay: number; w?: number; o?: number }[] {
  const parts: { d: string; delay: number; w?: number; o?: number }[] = [];
  const delayAt = (x: number) => 0.05 + (x / W) * 0.85;

  // deck + railing
  parts.push({ d: polyline(DECK_PTS), delay: 0.05 });
  parts.push({
    d: polyline(DECK_PTS.map(([x, y]) => [x, y - 3.2])),
    delay: 0.1,
    w: 1,
    o: 0.6,
  });

  // bottom chord (haunched)
  const bottom: [number, number][] = [];
  for (let x = 8; x <= 712; x += 8) bottom.push([x, deckY(x) + trussDepth(x)]);
  parts.push({ d: polyline(bottom), delay: 0.12 });

  // under-deck webbing: verticals and alternating diagonals, panel by panel
  const PANEL = 30;
  let flip = false;
  for (let x = 30; x <= 690; x += PANEL) {
    parts.push({
      d: `M${x} ${deckY(x).toFixed(1)} L${x} ${(deckY(x) + trussDepth(x)).toFixed(1)}`,
      delay: delayAt(x),
      w: 1,
      o: 0.75,
    });
    const x1 = Math.min(x + PANEL, 712);
    const from: [number, number] = flip
      ? [x, deckY(x) + trussDepth(x)]
      : [x, deckY(x)];
    const to: [number, number] = flip
      ? [x1, deckY(x1)]
      : [x1, deckY(x1) + trussDepth(x1)];
    parts.push({
      d: `M${from[0]} ${from[1].toFixed(1)} L${to[0]} ${to[1].toFixed(1)}`,
      delay: delayAt(x),
      w: 1,
      o: 0.55,
    });
    flip = !flip;
  }

  // camelback truss over the main span
  parts.push({ d: polyline(TOP_CHORD), delay: 0.45, w: 1.5 });
  for (const [x, y] of TOP_CHORD.slice(1, -1)) {
    parts.push({
      d: `M${x} ${deckY(x).toFixed(1)} L${x} ${y.toFixed(1)}`,
      delay: delayAt(x),
      w: 1,
      o: 0.8,
    });
  }
  for (let i = 0; i < TOP_CHORD.length - 1; i++) {
    // diagonals lean toward the crest, Pratt-fashion
    const [tx, ty] = TOP_CHORD[i + (i < 3 ? 1 : 0)];
    const bx = TOP_CHORD[i + (i < 3 ? 0 : 1)][0];
    parts.push({
      d: `M${bx} ${deckY(bx).toFixed(1)} L${tx} ${ty.toFixed(1)}`,
      delay: delayAt(bx),
      w: 1,
      o: 0.55,
    });
  }

  // piers: paired legs with a cap beam, down into the river
  for (const x of [...APPROACH_PIERS, ...MAIN_PIERS]) {
    const main = MAIN_PIERS.includes(x);
    const half = main ? 5 : 3.5;
    const top = deckY(x) + trussDepth(x);
    parts.push({
      d: `M${x - half} ${top.toFixed(1)} L${x + half} ${top.toFixed(1)}`,
      delay: delayAt(x),
      w: 1.2,
      o: 0.9,
    });
    for (const s of [-1, 1]) {
      parts.push({
        d: `M${x + s * half} ${top.toFixed(1)} L${x + s * (half - 1)} ${WATER_Y - 2}`,
        delay: delayAt(x) + 0.06,
        w: 1.2,
        o: 0.9,
      });
    }
  }

  return parts;
}

const PARTS = buildParts();

export function CentennialBridge({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${W} 144`}
      aria-label="Line drawing of the Centennial Bridge, Miramichi, against the sunset"
      role="img"
      className={`block h-auto w-full ${className}`}
    >
      <g
        fill="none"
        stroke="var(--river)"
        strokeWidth={1.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {PARTS.map((p, i) => (
          <path
            key={i}
            d={p.d}
            strokeWidth={p.w ?? 1.4}
            opacity={p.o ?? 1}
            pathLength={1}
            className="bridge-draw"
            style={{ animationDelay: `${p.delay}s` }}
          />
        ))}

        {/* the river beneath, and the piers' faint reflections */}
        <path
          d={`M0 ${WATER_Y} C 100 ${WATER_Y - 7}, 200 ${WATER_Y + 7}, ${CENTER} ${WATER_Y} S 620 ${WATER_Y - 8}, ${W} ${WATER_Y + 2}`}
          strokeWidth={1.3}
          opacity={0.5}
          pathLength={1}
          className="bridge-draw"
          style={{ animationDelay: "0.95s" }}
        />
        <path
          d={`M250 ${WATER_Y + 8} C 310 ${WATER_Y + 5}, 400 ${WATER_Y + 10}, 470 ${WATER_Y + 7}`}
          strokeWidth={1}
          opacity={0.28}
          pathLength={1}
          className="bridge-draw"
          style={{ animationDelay: "1.1s" }}
        />
        {[...APPROACH_PIERS, ...MAIN_PIERS].map((x) => (
          <path
            key={`r${x}`}
            d={`M${x} ${WATER_Y + 5} L${x} ${WATER_Y + 11}`}
            strokeWidth={1}
            opacity={0.22}
            pathLength={1}
            className="bridge-draw"
            style={{ animationDelay: "1.15s" }}
          />
        ))}
      </g>
    </svg>
  );
}

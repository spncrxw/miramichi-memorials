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
      aria-label="Line drawing of the Centennial Bridge, Miramichi, against a sunset sky"
      role="img"
      className={`block h-auto w-full ${className}`}
    >
      <defs>
        {/* Sky bands sampled from Miramichi sunset photographs: ember at the
            waterline, amber above it, apricot mid-sky, mauve cloud high up. */}
        <linearGradient id="cb-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--sky-mauve)" stopOpacity="0.12" />
          <stop offset="0.16" stopColor="var(--sky-mauve)" stopOpacity="0.3" />
          <stop offset="0.34" stopColor="var(--sky-mauve)" stopOpacity="0.36" />
          <stop offset="0.56" stopColor="var(--sky-rose)" stopOpacity="0.52" />
          <stop offset="0.84" stopColor="var(--sky-gold)" stopOpacity="0.68" />
          <stop offset="1" stopColor="var(--sky-gold)" stopOpacity="0.78" />
        </linearGradient>
        <radialGradient id="cb-sun">
          <stop offset="0" stopColor="var(--sky-sun)" stopOpacity="0.75" />
          <stop offset="0.5" stopColor="var(--sky-sun)" stopOpacity="0.34" />
          <stop offset="1" stopColor="var(--sky-sun)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cb-water-glow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--sky-gold)" stopOpacity="0.62" />
          <stop offset="1" stopColor="var(--sky-gold)" stopOpacity="0.05" />
        </linearGradient>
        {/* The wash melts into the paper at both margins instead of ending
            in a hard rectangle. */}
        <linearGradient id="cb-sky-edge" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" />
          <stop offset="0.14" stopColor="#fff" />
          <stop offset="0.86" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </linearGradient>
        <mask id="cb-sky-fade">
          <rect x="0" y="0" width={W} height="144" fill="url(#cb-sky-edge)" />
        </mask>
        <filter id="cb-cloud-soft" x="-20%" y="-150%" width="140%" height="400%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>

      {/* the sky, arriving like first light while the bridge draws */}
      <g className="bridge-sky" aria-hidden="true">
        <g className="sky-dawn" mask="url(#cb-sky-fade)">
          <rect x="0" y="0" width={W} height={WATER_Y} fill="url(#cb-sky)" />

          {/* the low sun, half gone behind the main span */}
          <ellipse cx={CENTER} cy={WATER_Y - 4} rx="185" ry="70" fill="url(#cb-sun)" />
          <circle cx={CENTER} cy={WATER_Y - 13} r="8" fill="var(--sky-sun)" opacity="0.8" />

          {/* ember streaks lying on the horizon; mauve cloud drawn out higher up */}
          <g fill="none" strokeLinecap="round" filter="url(#cb-cloud-soft)">
            <path d="M118 108 C 210 104.5, 330 104, 470 106.5 C 540 107.8, 590 109, 640 110.5" stroke="var(--sky-ember)" strokeWidth="3.8" opacity="0.55" />
            <path d="M210 117 C 300 114.5, 420 114, 560 116" stroke="var(--sky-ember)" strokeWidth="3" opacity="0.62" />
            <path d="M40 114 C 90 112.5, 130 112, 175 113" stroke="var(--sky-ember)" strokeWidth="2.6" opacity="0.45" />
            <path d="M86 96 C 160 93, 260 92.5, 350 94" stroke="var(--sky-rose)" strokeWidth="3.4" opacity="0.55" />
            <path d="M420 88 C 500 86, 570 86.5, 634 88.5" stroke="var(--sky-rose)" strokeWidth="3" opacity="0.5" />
            <path d="M500 100 C 560 98.5, 620 98.5, 676 100" stroke="var(--sky-rose)" strokeWidth="2.6" opacity="0.42" />
            <path d="M150 40 C 240 36, 340 35, 430 37.5" stroke="var(--sky-mauve)" strokeWidth="5.5" opacity="0.4" />
            <path d="M470 52 C 540 49.5, 600 49, 660 51" stroke="var(--sky-mauve)" strokeWidth="4.4" opacity="0.36" />
            <path d="M60 62 C 120 60, 180 59.5, 240 61" stroke="var(--sky-mauve)" strokeWidth="3.8" opacity="0.32" />
            <path d="M260 22 C 340 19, 430 18.5, 510 20.5" stroke="var(--sky-mauve)" strokeWidth="4.6" opacity="0.3" />
          </g>

          {/* the gold the river keeps after the sun is down */}
          <rect x="0" y={WATER_Y} width={W} height={144 - WATER_Y} fill="url(#cb-water-glow)" />
          <ellipse cx={CENTER} cy={WATER_Y + 9} rx="130" ry="11" fill="var(--sky-sun)" opacity="0.35" filter="url(#cb-cloud-soft)" />
        </g>
      </g>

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

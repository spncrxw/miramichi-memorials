/**
 * The Centennial Bridge — the steel truss crossing that carries you into
 * Miramichi, drawn as a single-weight line engraving. Each stroke draws
 * itself on page load, left to right, then the river passes beneath.
 */

const STROKE = {
  fill: "none",
  stroke: "var(--river)",
  strokeWidth: 1.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

// [path, drawDelaySeconds]
const PARTS: [string, number][] = [
  // deck
  ["M14 64 L626 64", 0],
  // lower chord under the approaches
  ["M60 64 L60 76 L200 76", 0.15],
  ["M440 76 L580 76 L580 64", 0.55],
  // under-deck webbing, west approach
  ["M60 76 L95 64 L130 76 L165 64 L200 76", 0.25],
  // under-deck webbing, east approach
  ["M440 76 L475 64 L510 76 L545 64 L580 76", 0.6],
  // main-span top chord: the rise over the channel
  ["M200 64 C 232 42, 262 31, 302 29 L338 29 C 378 31, 408 42, 440 64", 0.35],
  // main-span verticals
  ["M240 64 L240 41.5", 0.42],
  ["M280 64 L280 31.5", 0.46],
  ["M320 64 L320 29", 0.5],
  ["M360 64 L360 31.5", 0.54],
  ["M400 64 L400 41.5", 0.58],
  // main-span diagonals
  ["M200 64 L240 41.5 L280 64 L320 29 L360 64 L400 41.5 L440 64", 0.45],
  // piers to the water
  ["M60 64 L60 96", 0.1],
  ["M200 64 L200 98", 0.3],
  ["M440 64 L440 98", 0.62],
  ["M580 64 L580 96", 0.75],
];

export function CentennialBridge({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 640 120"
      aria-label="Line drawing of the Centennial Bridge, Miramichi"
      role="img"
      className={`block h-auto w-full ${className}`}
    >
      <g {...STROKE}>
        {PARTS.map(([d, delay], i) => (
          <path
            key={i}
            d={d}
            pathLength={1}
            className="bridge-draw"
            style={{ animationDelay: `${delay}s` }}
          />
        ))}
      </g>
      {/* the river passing beneath */}
      <path
        d="M0 104 C 90 96, 170 112, 290 104 S 500 92, 640 106"
        {...STROKE}
        strokeWidth={1.3}
        opacity={0.5}
        pathLength={1}
        className="bridge-draw"
        style={{ animationDelay: "0.9s" }}
      />
      <path
        d="M250 112 C 300 108, 350 114, 405 110"
        {...STROKE}
        strokeWidth={1}
        opacity={0.3}
        pathLength={1}
        className="bridge-draw"
        style={{ animationDelay: "1.05s" }}
      />
    </svg>
  );
}

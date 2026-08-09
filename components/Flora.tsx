/**
 * Hand-drawn botanical line art in the site's palette. The purple violet is
 * New Brunswick's provincial flower; lupines line every Maritime roadside in
 * June. Stroke-only drawings keep them quiet and engraved-feeling.
 */

function Petal({ angle }: { angle: number }) {
  return (
    <g transform={`rotate(${angle} 40 26)`}>
      <path
        d="M40 26 C 36.5 21, 36.5 14.5, 40 12.5 C 43.5 14.5, 43.5 21, 40 26"
        fill="none"
      />
    </g>
  );
}

/** A single violet bloom with stem, bud and leaf. */
export function VioletSprig({
  className = "",
  size = 56,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <svg
      viewBox="0 0 80 84"
      width={size}
      height={size * 1.05}
      aria-hidden="true"
      className={className}
      style={{ display: "block" }}
      stroke="var(--violet)"
      strokeWidth="1.4"
      strokeLinecap="round"
    >
      {/* main stem */}
      <path d="M40 80 C 41 66, 38 46, 40 33" fill="none" />
      {/* bloom */}
      <Petal angle={0} />
      <Petal angle={72} />
      <Petal angle={144} />
      <Petal angle={216} />
      <Petal angle={288} />
      <circle cx="40" cy="26" r="2" fill="var(--bronze)" stroke="none" />
      {/* side bud */}
      <path d="M40 62 C 32 58, 27 52, 26 46" fill="none" />
      <path
        d="M26 46 C 23.5 42.5, 24 37.5, 26.5 36.5 C 29.5 38, 29.5 43, 26 46"
        fill="none"
      />
      {/* leaf */}
      <path
        d="M41 68 C 50 68, 58 62, 58 54 C 58 50, 54 48, 50.5 50 C 45 53, 42 60, 41 68"
        fill="none"
      />
      <path d="M42.5 66 C 47 62, 51 57.5, 53.5 53" fill="none" opacity="0.65" />
    </svg>
  );
}

/** A sprig centered between two hairlines — the floral section divider. */
export function SprigDivider({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center gap-5 ${className}`} aria-hidden="true">
      <span className="h-px w-16 bg-[var(--hairline)] sm:w-24" />
      <VioletSprig size={34} />
      <span className="h-px w-16 bg-[var(--hairline)] sm:w-24" />
    </div>
  );
}

/** Lupine spike used in the panorama foreground. */
export function Lupine({
  height = 90,
  flip = false,
  className = "",
}: {
  height?: number;
  flip?: boolean;
  className?: string;
}) {
  // Florets alternate sides, larger toward the base, tight at the tip.
  const florets: string[] = [];
  for (let i = 0; i < 11; i++) {
    const y = 12 + i * 5.6;
    const r = 3.2 + i * 0.34;
    const side = i % 2 === 0 ? -1 : 1;
    const cx = 22 + side * (r + 2);
    florets.push(
      `M22 ${y} C ${cx} ${y + r * 0.5}, ${cx} ${y - r * 1.7}, 22 ${y - r * 1.8} C ${22 - side * 3} ${y - r * 1.2}, ${22 - side * 2} ${y - r * 0.2}, 22 ${y}`
    );
  }
  return (
    <svg
      viewBox="0 0 44 110"
      height={height}
      width={(height * 44) / 110}
      aria-hidden="true"
      className={className}
      style={{ display: "block", transform: flip ? "scaleX(-1)" : undefined }}
      stroke="var(--violet)"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      {/* stem */}
      <path d="M22 108 C 22 88, 21.4 46, 22 8" fill="none" />
      {florets.map((d, i) => (
        <path key={i} d={d} fill="var(--violet)" fillOpacity="0.42" />
      ))}
      {/* palmate leaves */}
      <g fill="none">
        <path d="M22 94 C 15 90, 9 89, 4 91" />
        <path d="M22 94 C 17 87, 13 84, 9 83" />
        <path d="M22 94 C 21 86, 19.5 81, 17 78" />
        <path d="M22 94 C 25 86, 27.5 82, 31 80" />
        <path d="M22 94 C 28 89, 34 88, 39 90" />
      </g>
    </svg>
  );
}

/** A spruce-forest silhouette across the full width, built from irregular
 * conifer spikes. Deterministic — same ridge every render. */
function spruceRidge(baseY: number, amp: number, phase: number): string {
  const S = [0.62, 0.95, 0.4, 0.78, 0.55, 1, 0.35, 0.7, 0.88, 0.48, 0.8, 0.3, 0.92, 0.58, 0.72, 0.42];
  // Overlapping triangles union into a forest silhouette (nonzero fill).
  let x = -30;
  let i = phase;
  let d = "";
  while (x < 1460) {
    const h = amp * (0.35 + 0.65 * S[i % S.length]);
    const w = 26 + 30 * S[(i + 5) % S.length];
    d += `M${x.toFixed(1)} ${baseY} L${(x + w * 0.5).toFixed(1)} ${(baseY - h).toFixed(1)} L${(x + w).toFixed(1)} ${baseY} Z `;
    x += w * 0.48;
    i++;
  }
  // ground band under the trees
  d += `M-30 ${baseY - 1} L1460 ${baseY - 1} L1460 220 L-30 220 Z`;
  return d;
}

/**
 * The signature scene: the Miramichi at first light — layered spruce banks,
 * the slow water, a salmon rising, lupines on the near shore.
 */
export function RiverPanorama({ className = "" }: { className?: string }) {
  return (
    <div className={`relative overflow-hidden ${className}`} aria-hidden="true">
      <svg
        viewBox="0 0 1440 220"
        preserveAspectRatio="xMidYMax slice"
        className="block h-[170px] w-full sm:h-[220px]"
      >
        <defs>
          <linearGradient id="mm-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--dawn)" stopOpacity="0" />
            <stop offset="1" stopColor="var(--dawn)" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="mm-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--water)" stopOpacity="0.55" />
            <stop offset="1" stopColor="var(--water)" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="mm-mist" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--paper)" stopOpacity="0" />
            <stop offset="1" stopColor="var(--paper)" stopOpacity="0.85" />
          </linearGradient>
        </defs>

        {/* dawn wash */}
        <rect x="0" y="0" width="1440" height="220" fill="url(#mm-sky)" />

        {/* spruce banks, far to near */}
        <path d={spruceRidge(138, 52, 2)} fill="var(--river)" opacity="0.14" />
        <path d={spruceRidge(144, 68, 9)} fill="var(--river)" opacity="0.24" />
        <path d={spruceRidge(148, 86, 13)} fill="var(--river)" opacity="0.36" />

        {/* mist lying low on the water line */}
        <rect x="0" y="118" width="1440" height="30" fill="url(#mm-mist)" />

        {/* the water */}
        <rect x="0" y="146" width="1440" height="74" fill="url(#mm-water)" />
        <path
          d="M0 164 C 140 152, 260 178, 420 166 S 720 146, 900 166 S 1230 182, 1440 158"
          fill="none"
          stroke="var(--river)"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.5"
        />
        <path
          d="M0 188 C 180 178, 330 198, 520 188 S 860 172, 1040 188 S 1320 200, 1440 182"
          fill="none"
          stroke="var(--river)"
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.28"
        />

        {/* a salmon rising, just a ripple */}
        <g stroke="var(--river)" fill="none" strokeWidth="1.2" opacity="0.5">
          <ellipse cx="1084" cy="172" rx="16" ry="3.6" />
          <ellipse cx="1084" cy="172" rx="7" ry="1.8" opacity="0.8" />
          <path d="M1076 166 C 1080 162.5, 1088 162.5, 1092 166" opacity="0.7" />
        </g>
      </svg>

      {/* lupines on the near bank */}
      <div className="pointer-events-none absolute bottom-0 left-[3%] flex items-end gap-0.5 opacity-90">
        <Lupine height={84} />
        <Lupine height={118} flip />
        <Lupine height={68} />
      </div>
      <div className="pointer-events-none absolute right-[4%] bottom-0 hidden items-end gap-0.5 opacity-90 sm:flex">
        <Lupine height={74} flip />
        <Lupine height={104} />
      </div>
    </div>
  );
}

/**
 * Hand-drawn botanical and river line art in the site's palette. The purple
 * violet is New Brunswick's provincial flower; lupines and ox-eye daisies
 * line every Maritime roadside in June; the salmon and the guide's canoe
 * belong to the Miramichi as much as the water does.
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
      <path d="M40 80 C 41 66, 38 46, 40 33" fill="none" />
      <Petal angle={0} />
      <Petal angle={72} />
      <Petal angle={144} />
      <Petal angle={216} />
      <Petal angle={288} />
      <circle cx="40" cy="26" r="2" fill="var(--bronze)" stroke="none" />
      <path d="M40 62 C 32 58, 27 52, 26 46" fill="none" />
      <path
        d="M26 46 C 23.5 42.5, 24 37.5, 26.5 36.5 C 29.5 38, 29.5 43, 26 46"
        fill="none"
      />
      <path
        d="M41 68 C 50 68, 58 62, 58 54 C 58 50, 54 48, 50.5 50 C 45 53, 42 60, 41 68"
        fill="none"
      />
      <path d="M42.5 66 C 47 62, 51 57.5, 53.5 53" fill="none" opacity="0.65" />
    </svg>
  );
}

/** An ox-eye daisy on a bending stem. */
export function Daisy({
  size = 46,
  lean = 0,
  className = "",
}: {
  size?: number;
  lean?: number;
  className?: string;
}) {
  const petals = Array.from({ length: 9 }, (_, i) => i * 40);
  return (
    <svg
      viewBox="0 0 60 84"
      width={size * (60 / 84)}
      height={size}
      aria-hidden="true"
      className={className}
      style={{ display: "block", transform: lean ? `rotate(${lean}deg)` : undefined }}
      stroke="var(--bronze)"
      strokeWidth="1.25"
      strokeLinecap="round"
      fill="none"
    >
      <path d="M30 82 C 31 66, 29 42, 30 30" />
      <path d="M30 62 C 36 58, 40 53, 41 48" opacity="0.7" />
      {petals.map((a) => (
        <g key={a} transform={`rotate(${a} 30 21)`}>
          <path d="M30 15.5 C 28.6 11, 28.6 7.5, 30 6 C 31.4 7.5, 31.4 11, 30 15.5" />
        </g>
      ))}
      <circle cx="30" cy="21" r="3.4" fill="var(--bronze)" fillOpacity="0.35" />
    </svg>
  );
}

/** Lupine spike. */
export function Lupine({
  height = 90,
  flip = false,
  className = "",
}: {
  height?: number;
  flip?: boolean;
  className?: string;
}) {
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
      <path d="M22 108 C 22 88, 21.4 46, 22 8" fill="none" />
      {florets.map((d, i) => (
        <path key={i} d={d} fill="var(--violet)" fillOpacity="0.42" />
      ))}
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

/** A gathered wildflower spray — lupine, violet, daisy, river grasses. */
export function FloralSpray({
  height = 190,
  flip = false,
  className = "",
}: {
  height?: number;
  flip?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`flex items-end ${className}`}
      style={{ transform: flip ? "scaleX(-1)" : undefined, height }}
    >
      <svg
        viewBox="0 0 30 60"
        height={height * 0.42}
        width={(height * 0.42) / 2}
        stroke="var(--river)"
        strokeWidth="1.1"
        strokeLinecap="round"
        fill="none"
        opacity="0.6"
        style={{ display: "block", marginRight: -6 }}
      >
        <path d="M15 58 C 13 40, 8 24, 3 12" />
        <path d="M15 58 C 16 38, 18 22, 24 8" />
        <path d="M15 58 C 15 42, 14 30, 13 20" />
      </svg>
      <Lupine height={height * 0.85} />
      <Daisy size={height * 0.38} lean={-7} className="-ml-2" />
      <VioletSprig size={height * 0.34} className="-ml-1.5" />
    </div>
  );
}

/** A garland divider: daisy — violet — daisy between hairlines. */
export function GarlandDivider({ className = "" }: { className?: string }) {
  return (
    <div
      className={`flex items-end justify-center gap-4 ${className}`}
      aria-hidden="true"
    >
      <span className="mb-3 h-px w-12 bg-[var(--hairline)] sm:w-20" />
      <Daisy size={30} lean={-8} />
      <VioletSprig size={38} />
      <Daisy size={30} lean={8} />
      <span className="mb-3 h-px w-12 bg-[var(--hairline)] sm:w-20" />
    </div>
  );
}

/** An Atlantic salmon mid-leap — the classic arched curve, head re-entering. */
export function LeapingSalmon({
  width = 72,
  className = "",
}: {
  width?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 70 52"
      width={width}
      height={(width * 52) / 70}
      aria-hidden="true"
      className={className}
      style={{ display: "block" }}
      stroke="var(--river)"
      strokeWidth="1.35"
      strokeLinecap="round"
      fill="none"
    >
      {/* back: tail low at left, arcing up and over */}
      <path d="M11 40 C 14 22, 32 8, 47 15 C 53 18, 56.5 23, 57.5 29" />
      {/* belly */}
      <path d="M15.5 43.5 C 19 29, 31 17.5, 44 21.5 C 49.5 23.5, 52.5 27.5, 53 31.5" />
      {/* head closing toward the water */}
      <path d="M57.5 29 C 57.8 31.5, 56 32.5, 53 31.5" />
      <circle cx="54" cy="26.6" r="1" fill="var(--river)" stroke="none" />
      {/* gill curve */}
      <path d="M49.5 17.5 C 48.5 20.5, 48.6 23.5, 50 26.5" opacity="0.7" />
      {/* forked tail */}
      <path d="M11 40 C 7.5 38.5, 4.5 38.5, 2 39.5 C 4.8 41.6, 6 44, 6.2 47 C 9 45.6, 12.5 45.3, 15.5 43.5" />
      {/* dorsal fin on the crest */}
      <path d="M29 10.6 C 30.5 7, 34 5.6, 37 6.4 C 35 8.4, 33.8 10, 33.4 11.6" opacity="0.85" />
      {/* adipose */}
      <path d="M44.5 14 C 45.8 12.8, 47.2 12.6, 48.2 13.1" opacity="0.7" />
      {/* pectoral fin */}
      <path d="M47 25 C 44.5 27.5, 41.5 28.8, 38.8 28.8" opacity="0.7" />
      {/* droplets trailing off the tail */}
      <path d="M8 34 C 8.8 32.8, 10 32.2, 11 32.4" opacity="0.45" />
      <circle cx="5.5" cy="30" r="0.8" fill="var(--river)" stroke="none" opacity="0.4" />
      <circle cx="12" cy="27" r="0.7" fill="var(--river)" stroke="none" opacity="0.3" />
    </svg>
  );
}

/** A river guide's canoe, two figures and a rod — as a quiet silhouette. */
export function AnglerCanoe({
  width = 92,
  className = "",
}: {
  width?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 92 30"
      width={width}
      height={(width * 30) / 92}
      aria-hidden="true"
      className={className}
      style={{ display: "block" }}
    >
      <g fill="var(--river)" stroke="none">
        {/* hull */}
        <path d="M6 18 C 20 22.5, 66 22.5, 84 17.5 C 82 21.5, 74 25, 45 25 C 20 25, 9 21.5, 6 18 Z" />
        {/* stern paddler */}
        <path d="M64 18 C 63.5 14.5, 64.5 11.5, 67 10.5 C 69.5 11.5, 70 14.5, 69.5 18 Z" />
        <circle cx="66.8" cy="8.6" r="2.1" />
        {/* bow angler, mid-cast */}
        <path d="M27 18 C 26.5 14, 27.5 11, 30 10 C 32.5 11, 33 14, 32.5 18 Z" />
        <circle cx="29.8" cy="8" r="2.1" />
      </g>
      <g stroke="var(--river)" fill="none" strokeWidth="1" strokeLinecap="round">
        {/* rod and line */}
        <path d="M31 9 L14 2" />
        <path d="M14 2 C 10 6, 8 10, 8.5 14" opacity="0.65" />
        {/* paddle */}
        <path d="M68 10 L74 19" />
      </g>
    </svg>
  );
}

/** Soft-edged spruce silhouette: overlapping trees, rounded by their stroke. */
function spruceRidge(baseY: number, amp: number, phase: number): string {
  const S = [0.62, 0.95, 0.4, 0.78, 0.55, 1, 0.35, 0.7, 0.88, 0.48, 0.8, 0.3, 0.92, 0.58, 0.72, 0.42];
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
  d += `M-30 ${baseY - 1} L1460 ${baseY - 1} L1460 220 L-30 220 Z`;
  return d;
}

/**
 * The signature scene: the Miramichi at first light — soft spruce banks, low
 * mist drifting, a guide's canoe on the pool, a salmon leaping, lupines and
 * violets on the near shore.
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
          <filter id="mm-soft-far" x="-5%" y="-40%" width="110%" height="180%">
            <feGaussianBlur stdDeviation="2.2" />
          </filter>
          <filter id="mm-soft-mid" x="-5%" y="-40%" width="110%" height="180%">
            <feGaussianBlur stdDeviation="1.4" />
          </filter>
          <filter id="mm-soft-near" x="-5%" y="-40%" width="110%" height="180%">
            <feGaussianBlur stdDeviation="0.7" />
          </filter>
        </defs>

        {/* dawn wash */}
        <rect x="0" y="0" width="1440" height="220" fill="url(#mm-sky)" />

        {/* spruce banks, far to near — blurred into the morning air */}
        <path
          d={spruceRidge(138, 50, 2)}
          fill="var(--river)"
          stroke="var(--river)"
          strokeWidth="4"
          strokeLinejoin="round"
          opacity="0.13"
          filter="url(#mm-soft-far)"
        />
        <path
          d={spruceRidge(144, 64, 9)}
          fill="var(--river)"
          stroke="var(--river)"
          strokeWidth="4"
          strokeLinejoin="round"
          opacity="0.22"
          filter="url(#mm-soft-mid)"
        />
        <path
          d={spruceRidge(148, 82, 13)}
          fill="var(--river)"
          stroke="var(--river)"
          strokeWidth="4"
          strokeLinejoin="round"
          opacity="0.32"
          filter="url(#mm-soft-near)"
        />

        {/* mist lying low on the water line, drifting very slowly */}
        <g className="mist-drift">
          <rect x="-80" y="112" width="1600" height="36" fill="url(#mm-mist)" />
        </g>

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

        {/* the guide's canoe resting on the pool */}
        <g transform="translate(300 138)" opacity="0.5">
          <AnglerCanoeInline />
        </g>

        {/* rise rings where the salmon left the water */}
        <g stroke="var(--river)" fill="none" strokeWidth="1.2" className="rise-rings">
          <ellipse cx="1064" cy="172" rx="16" ry="3.6" opacity="0.45" />
          <ellipse cx="1064" cy="172" rx="7" ry="1.8" opacity="0.6" />
        </g>
      </svg>

      {/* the salmon, clear of the water above its rise rings */}
      <div className="pointer-events-none absolute right-[24%] bottom-[40px] opacity-75 sm:bottom-[52px]">
        <LeapingSalmon width={64} />
      </div>

      {/* wildflowers on the near bank */}
      <div className="pointer-events-none absolute bottom-0 left-[3%] flex items-end gap-0.5 opacity-90">
        <Daisy size={40} lean={-6} />
        <Lupine height={84} />
        <Lupine height={118} flip />
        <Lupine height={68} />
        <VioletSprig size={40} className="-ml-1" />
      </div>
      <div className="pointer-events-none absolute left-[30%] bottom-0 hidden items-end opacity-70 md:flex">
        <Daisy size={34} lean={5} />
        <VioletSprig size={34} className="-ml-1.5" />
      </div>
      <div className="pointer-events-none absolute right-[38%] bottom-0 hidden items-end opacity-70 lg:flex">
        <VioletSprig size={30} />
        <Daisy size={38} lean={-7} className="-ml-1.5" />
      </div>
      <div className="pointer-events-none absolute right-[4%] bottom-0 hidden items-end gap-0.5 opacity-90 sm:flex">
        <Daisy size={42} lean={7} />
        <Lupine height={74} flip />
        <Lupine height={104} />
        <VioletSprig size={36} className="-ml-1" />
      </div>
    </div>
  );
}

/** Canoe drawn with absolute coordinates for use inside the panorama SVG. */
function AnglerCanoeInline() {
  return (
    <>
      <g fill="var(--river)" stroke="none">
        <path d="M6 18 C 20 22.5, 66 22.5, 84 17.5 C 82 21.5, 74 25, 45 25 C 20 25, 9 21.5, 6 18 Z" />
        <path d="M64 18 C 63.5 14.5, 64.5 11.5, 67 10.5 C 69.5 11.5, 70 14.5, 69.5 18 Z" />
        <circle cx="66.8" cy="8.6" r="2.1" />
        <path d="M27 18 C 26.5 14, 27.5 11, 30 10 C 32.5 11, 33 14, 32.5 18 Z" />
        <circle cx="29.8" cy="8" r="2.1" />
      </g>
      <g stroke="var(--river)" fill="none" strokeWidth="1" strokeLinecap="round">
        <path d="M31 9 L14 2" />
        <path d="M14 2 C 10 6, 8 10, 8.5 14" opacity="0.65" />
        <path d="M68 10 L74 19" />
      </g>
    </>
  );
}

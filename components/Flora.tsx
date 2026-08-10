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
      <span className="sway-2" style={{ marginRight: -6 }}>
        <svg
          viewBox="0 0 30 60"
          height={height * 0.42}
          width={(height * 0.42) / 2}
          stroke="var(--river)"
          strokeWidth="1.1"
          strokeLinecap="round"
          fill="none"
          opacity="0.6"
          style={{ display: "block" }}
        >
          <path d="M15 58 C 13 40, 8 24, 3 12" />
          <path d="M15 58 C 16 38, 18 22, 24 8" />
          <path d="M15 58 C 15 42, 14 30, 13 20" />
        </svg>
      </span>
      <span className="sway-1"><Lupine height={height * 0.85} /></span>
      <span className="sway-3 -ml-2"><Daisy size={height * 0.38} lean={-7} /></span>
      <span className="sway-2 -ml-1.5"><VioletSprig size={height * 0.34} /></span>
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
      <span className="sway-1"><Daisy size={30} lean={-8} /></span>
      <span className="sway-2"><VioletSprig size={38} /></span>
      <span className="sway-3"><Daisy size={30} lean={8} /></span>
      <span className="mb-3 h-px w-12 bg-[var(--hairline)] sm:w-20" />
    </div>
  );
}

/**
 * An Atlantic salmon mid-leap: one closed silver body arched over the water,
 * bright against the pool, with its fins, spots and lateral line in place.
 */
export function LeapingSalmon({
  width = 84,
  className = "",
}: {
  width?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 84 64"
      width={width}
      height={(width * 64) / 84}
      aria-hidden="true"
      className={className}
      style={{ display: "block" }}
      stroke="var(--river)"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* dorsal fin */}
      <path
        d="M33.5 15.8 C 34.3 11.8, 37 10.2, 40.5 10.8 C 39.2 12.6, 38.3 14.2, 37.8 15.4 Z"
        fill="var(--paper-raised)"
      />
      {/* adipose nub */}
      <path d="M26 19.8 C 26.6 18.4, 27.8 17.8, 28.8 18" fill="none" opacity="0.8" />

      {/* the body: snout → back over the crest → tail fork → belly → jaw */}
      <path
        d="M70 36
           C 68.5 31.5, 66.8 27.2, 64 24.5
           C 59 20, 50.5 14.8, 44 14.4
           C 37 14.2, 30.5 17.5, 26 22
           C 22.5 25.5, 19 29.5, 17 34
           C 14.2 33, 10.8 32.4, 8 33
           C 10 35.4, 11 37.6, 11.5 40
           C 11.2 42.4, 10.6 44.8, 10 47
           C 13 46.6, 16.8 44.4, 19.5 40
           C 23 35, 26.5 32.6, 30 31
           C 35 28.6, 39.5 26.3, 44 25.8
           C 49 25.4, 54 26.6, 58 29
           C 61 30.8, 64.5 32.8, 66.5 34.2
           C 67.8 34.8, 69 35.4, 70 36 Z"
        fill="var(--paper-raised)"
      />

      {/* pectoral fin swept back under the gill */}
      <path
        d="M58.5 30.2 C 55.5 33, 52 34.6, 48.6 34.6 C 50.5 32.2, 53.5 30.4, 56.5 29.5 Z"
        fill="var(--paper-raised)"
        opacity="0.95"
      />
      {/* small ventral fin */}
      <path d="M33 30.6 C 32 32.4, 30.4 33.6, 28.6 34" fill="none" opacity="0.6" strokeWidth="1" />

      {/* tail rays */}
      <path d="M11.5 36 C 13.5 37, 15.4 37.8, 17.4 38.2" fill="none" opacity="0.4" strokeWidth="0.9" />
      <path d="M12.6 43 C 14.4 42, 16.2 40.8, 17.8 39.4" fill="none" opacity="0.4" strokeWidth="0.9" />

      {/* gill cover */}
      <path d="M60.5 25.5 C 59 27.5, 58.8 29.8, 60 32" fill="none" opacity="0.75" />
      {/* eye */}
      <circle cx="63.8" cy="28.8" r="1.15" fill="var(--river)" stroke="none" />
      {/* jaw line */}
      <path d="M67.5 34.6 C 65.5 34, 63.5 33.2, 62 32.2" fill="none" opacity="0.6" strokeWidth="1" />

      {/* lateral line along the arc */}
      <path
        d="M20 36 C 27 27.5, 36 21.4, 44 20.6 C 50.5 20, 56 22.6, 60.5 26.5"
        fill="none"
        opacity="0.38"
        strokeWidth="1"
      />
      {/* spots above the lateral line */}
      <g fill="var(--river)" stroke="none" opacity="0.55">
        <circle cx="30" cy="21.8" r="0.8" />
        <circle cx="36.5" cy="18.2" r="0.8" />
        <circle cx="43.5" cy="17" r="0.8" />
        <circle cx="50" cy="18.2" r="0.8" />
        <circle cx="56" cy="21.3" r="0.75" />
        <circle cx="33" cy="25.5" r="0.65" opacity="0.7" />
        <circle cx="40" cy="22.6" r="0.65" opacity="0.7" />
        <circle cx="47" cy="22" r="0.65" opacity="0.7" />
      </g>

      {/* water coming off the leap */}
      <g fill="var(--river)" stroke="none">
        <circle cx="7" cy="28.5" r="0.85" opacity="0.4" />
        <circle cx="12.5" cy="24" r="0.7" opacity="0.32" />
        <circle cx="9.5" cy="19.5" r="0.6" opacity="0.25" />
        <circle cx="16" cy="47.5" r="0.7" opacity="0.3" />
      </g>
      <path d="M4.5 36 C 5.8 34.6, 7.4 33.8, 9 33.6" fill="none" opacity="0.4" strokeWidth="0.9" />
    </svg>
  );
}

/**
 * A Miramichi guide's canoe on the pool: the guide astern with his paddle
 * trailing, the angler forward mid back-cast, the fly line looping behind.
 */
export function AnglerCanoeArt() {
  return (
    <>
      {/* fly line: a long open loop trailing behind the caster */}
      <g stroke="var(--river)" fill="none" strokeWidth="0.9" strokeLinecap="round">
        <path
          d="M126 2 C 114 -3.5, 96 -4.5, 80 -1.5 C 66 1.2, 55 5.5, 48 9.5 C 45.5 11, 45.8 13, 48.5 12.6 C 50.5 12.3, 52.5 11.2, 54 9.8"
          opacity="0.85"
        />
      </g>
      {/* rod, flexed under the cast */}
      <path
        d="M106.5 11 C 113.5 8.8, 120.5 5.5, 126 2"
        stroke="var(--river)"
        fill="none"
        strokeWidth="1.1"
        strokeLinecap="round"
      />

      <g fill="var(--river)" stroke="none">
        {/* hull: low sheer, both stems swept up */}
        <path d="M10 30 C 24 34.5, 48 37.2, 74 37.2 C 100 37.2, 122 34.5, 138 29 C 129 37.5, 116 41.8, 74 42.6 C 38 42.6, 18 38.5, 10 30 Z" />

        {/* the guide, astern: seated square, both hands on his paddle */}
        <path d="M33.5 37 C 32.8 30, 33.6 24, 36.6 20.5 C 37.6 19.4, 39.6 19.4, 40.6 20.5 C 42.4 24, 42.8 30, 43.4 36.8 Z" />
        {/* upper arm to the grip, forearm to the shaft */}
        <path d="M39.5 21.2 C 42 20.9, 44.4 21.6, 45.9 23 C 46.4 23.8, 46 24.7, 45 24.5 C 43 24.2, 41 23.5, 39.5 22.7 Z" />
        <path d="M41 26.5 C 42.6 26.8, 44 27.8, 45.1 29.2 C 45.6 30, 45 30.8, 44.2 30.4 C 42.8 29.9, 41.5 29, 40.8 28.1 Z" />
        <circle cx="46.2" cy="23.6" r="1" />
        <circle cx="45.2" cy="29.8" r="1" />
        {/* head under a brimmed guide's hat */}
        <circle cx="38.8" cy="16.6" r="2.6" />
        <path d="M35.9 14.9 C 36.1 12.6, 37.4 11.4, 38.8 11.4 C 40.2 11.4, 41.5 12.6, 41.7 14.9 Z" />
        <path d="M34 15.3 C 36 14.5, 41.6 14.5, 43.6 15.3 C 41.6 16.15, 36 16.15, 34 15.3 Z" />

        {/* the angler, forward: rod hand high, line hand pinching the running line */}
        <path d="M91.5 36.4 C 91 28.5, 92 21.5, 95.5 17.8 C 96.6 16.6, 98.6 16.7, 99.6 17.9 C 101.6 21.5, 101.8 28.5, 102.3 36.2 Z" />
        <path d="M97.6 19.6 C 100 17.2, 102.8 14.4, 105.3 11.7 C 106.1 10.9, 107.2 11.8, 106.6 12.7 C 104.6 15.3, 101.8 18.3, 99.2 20.7 Z" />
        <path d="M94.5 21 C 92.8 21.8, 91.1 23, 89.9 24.4 C 89.3 25.2, 90 26.1, 90.9 25.6 C 92.3 24.8, 93.9 23.6, 95.2 22.6 Z" />
        <circle cx="89.7" cy="25.1" r="0.95" />
        {/* head under a fishing cap, brim forward */}
        <circle cx="97.9" cy="14.4" r="2.7" />
        <path d="M95.3 12.8 C 95.5 10.6, 96.9 9.4, 98.3 9.5 C 99.7 9.6, 100.7 10.8, 100.7 12.6 Z" />
      </g>

      <g stroke="var(--river)" fill="none" strokeLinecap="round">
        {/* cap brim */}
        <path d="M100.5 12.4 L 103.2 12.9" strokeWidth="1.1" />
        {/* running line from his line hand up to the rod butt */}
        <path d="M89.9 24.6 C 94.5 20.5, 100 15.8, 105.2 12.4" strokeWidth="0.7" opacity="0.5" />
        {/* paddle shaft trailing aft into the water */}
        <path d="M46.8 21.5 L 41 44" strokeWidth="1.2" />
      </g>
      {/* paddle blade entering the water */}
      <path
        d="M41.8 42 C 40 45.5, 38.6 48.5, 38.4 51 C 40.9 50.2, 43 48, 44.3 44.6 Z"
        fill="var(--river)"
        stroke="none"
        opacity="0.85"
      />
      {/* the canoe's broken reflection */}
      <g stroke="var(--river)" fill="none" strokeWidth="1" strokeLinecap="round" opacity="0.22">
        <path d="M30 46.5 C 50 48.5, 90 48.5, 116 46" />
        <path d="M52 50 C 68 51.2, 88 51, 102 49.6" opacity="0.7" />
      </g>
    </>
  );
}

/** Standalone version of the canoe scene. */
export function AnglerCanoe({
  width = 140,
  className = "",
}: {
  width?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 148 56"
      width={width}
      height={(width * 56) / 148}
      aria-hidden="true"
      className={className}
      style={{ display: "block", overflow: "visible" }}
    >
      <AnglerCanoeArt />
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
        <g transform="translate(280 132) scale(0.92)" opacity="0.62">
          <AnglerCanoeArt />
        </g>

        {/* rise rings where the salmon left the water */}
        <g stroke="var(--river)" fill="none" strokeWidth="1.2" className="rise-rings">
          <ellipse cx="1064" cy="172" rx="16" ry="3.6" opacity="0.45" />
          <ellipse cx="1064" cy="172" rx="7" ry="1.8" opacity="0.6" />
        </g>
      </svg>

      {/* the salmon, just clear of the water above its rise rings */}
      <div className="pointer-events-none absolute right-[24%] bottom-[22px] opacity-85 sm:bottom-[30px]">
        <LeapingSalmon width={68} />
      </div>

      {/* wildflowers on the near bank, swaying in the river breeze */}
      <div className="pointer-events-none absolute bottom-0 left-[3%] flex items-end gap-0.5 opacity-90">
        <span className="sway-2"><Daisy size={40} lean={-6} /></span>
        <span className="sway-1"><Lupine height={84} /></span>
        <span className="sway-3"><Lupine height={118} flip /></span>
        <span className="sway-2"><Lupine height={68} /></span>
        <span className="sway-1 -ml-1"><VioletSprig size={40} /></span>
      </div>
      <div className="pointer-events-none absolute left-[17%] bottom-0 hidden items-end opacity-75 sm:flex">
        <span className="sway-3"><Lupine height={62} /></span>
        <span className="sway-1 -ml-1"><Daisy size={34} lean={6} /></span>
      </div>
      <div className="pointer-events-none absolute left-[30%] bottom-0 hidden items-end opacity-70 md:flex">
        <span className="sway-2"><Daisy size={34} lean={5} /></span>
        <span className="sway-3 -ml-1.5"><VioletSprig size={34} /></span>
      </div>
      <div className="pointer-events-none absolute left-[46%] bottom-0 hidden items-end opacity-65 lg:flex">
        <span className="sway-1"><VioletSprig size={28} /></span>
        <span className="sway-2 -ml-1"><Daisy size={30} lean={-5} /></span>
      </div>
      <div className="pointer-events-none absolute right-[38%] bottom-0 hidden items-end opacity-70 lg:flex">
        <span className="sway-1"><VioletSprig size={30} /></span>
        <span className="sway-3 -ml-1.5"><Daisy size={38} lean={-7} /></span>
        <span className="sway-2 -ml-1"><Lupine height={56} flip /></span>
      </div>
      <div className="pointer-events-none absolute right-[16%] bottom-0 hidden items-end opacity-75 md:flex">
        <span className="sway-2"><Daisy size={32} lean={8} /></span>
        <span className="sway-1 -ml-1"><Lupine height={66} /></span>
      </div>
      <div className="pointer-events-none absolute right-[4%] bottom-0 hidden items-end gap-0.5 opacity-90 sm:flex">
        <span className="sway-3"><Daisy size={42} lean={7} /></span>
        <span className="sway-2"><Lupine height={74} flip /></span>
        <span className="sway-1"><Lupine height={104} /></span>
        <span className="sway-3 -ml-1"><VioletSprig size={36} /></span>
      </div>
    </div>
  );
}


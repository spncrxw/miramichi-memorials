/**
 * The sunset laid across the whole masthead — a full-bleed wash behind the
 * bridge, its colours from photographs of the Miramichi at dusk: mauve
 * cloud high up, apricot mid-sky, and an amber glow lying low where the
 * bridge meets the water. preserveAspectRatio="none" pins the horizon at a
 * fixed height while the sky stretches to any viewport width.
 */
export function SunsetSky() {
  return (
    <div
      aria-hidden="true"
      className="sunset-sky sky-dawn pointer-events-none absolute inset-x-0 top-0 -z-10 h-[320px] overflow-hidden sm:h-[400px]"
    >
      <svg className="h-full w-full" viewBox="0 0 1440 400" preserveAspectRatio="none">
        <defs>
          <linearGradient id="sky-air" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--sky-mauve)" stopOpacity="0" />
            <stop offset="0.1" stopColor="var(--sky-mauve)" stopOpacity="0.17" />
            <stop offset="0.26" stopColor="var(--sky-mauve)" stopOpacity="0.19" />
            <stop offset="0.38" stopColor="var(--sky-rose)" stopOpacity="0.24" />
            <stop offset="0.47" stopColor="var(--sky-gold)" stopOpacity="0.18" />
            <stop offset="0.56" stopColor="var(--sky-gold)" stopOpacity="0.12" />
            <stop offset="0.78" stopColor="var(--sky-gold)" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="sky-glow">
            <stop offset="0" stopColor="var(--sky-sun)" stopOpacity="0.22" />
            <stop offset="0.55" stopColor="var(--sky-sun)" stopOpacity="0.1" />
            <stop offset="1" stopColor="var(--sky-sun)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="sky-warmth">
            <stop offset="0" stopColor="var(--sky-ember)" stopOpacity="0.08" />
            <stop offset="1" stopColor="var(--sky-ember)" stopOpacity="0" />
          </radialGradient>
          <filter id="sky-soft" x="-30%" y="-300%" width="160%" height="700%">
            <feGaussianBlur stdDeviation="6.5" />
          </filter>
        </defs>

        <rect width="1440" height="400" fill="url(#sky-air)" />
        {/* the sun's warmth low over the river, widest first, then the glow */}
        <ellipse cx="720" cy="170" rx="560" ry="150" fill="url(#sky-warmth)" />
        <ellipse cx="720" cy="168" rx="340" ry="105" fill="url(#sky-glow)" />

        {/* cloud drawn out long and thin by the evening wind */}
        <g fill="none" strokeLinecap="round" filter="url(#sky-soft)">
          <path d="M180 52 C 400 40, 640 38, 900 46 C 1010 49, 1110 54, 1190 60" stroke="var(--sky-mauve)" strokeWidth="12" opacity="0.15" />
          <path d="M560 96 C 760 88, 980 88, 1180 96" stroke="var(--sky-mauve)" strokeWidth="10" opacity="0.13" />
          <path d="M60 84 C 200 78, 360 77, 500 81" stroke="var(--sky-mauve)" strokeWidth="9" opacity="0.12" />
          <path d="M80 120 C 240 113, 420 112, 560 117" stroke="var(--sky-rose)" strokeWidth="9" opacity="0.15" />
          <path d="M820 134 C 1000 128, 1180 128, 1330 134" stroke="var(--sky-rose)" strokeWidth="8" opacity="0.14" />
          <path d="M300 158 C 500 152, 720 151, 950 156 C 1050 158, 1130 161, 1200 164" stroke="var(--sky-ember)" strokeWidth="5.5" opacity="0.1" />
          <path d="M480 176 C 640 172, 820 172, 990 176" stroke="var(--sky-rose)" strokeWidth="4.5" opacity="0.12" />
        </g>
      </svg>
    </div>
  );
}

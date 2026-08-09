/** The signature motif: a single quiet meander, the river that names the city. */
export function RiverLine({
  className = "",
  stroke = "var(--river)",
  animate = false,
}: {
  className?: string;
  stroke?: string;
  animate?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 1200 44"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`block h-[22px] w-full ${className}`}
    >
      <path
        d="M0 24 C 120 8, 220 38, 360 26 S 620 6, 780 26 S 1050 40, 1200 18"
        fill="none"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.55"
        className={animate ? "river-draw" : undefined}
      />
    </svg>
  );
}

import type { ShownLevel } from "@/lib/family";
import { LEVEL_LABELS } from "@/components/family/format";

/**
 * A relationship's proof level as a small pill. The level is always written
 * out; the border (solid, dashed, dotted) only repeats it for the eye.
 */
const STYLE: Record<ShownLevel, string> = {
  proven: "border-solid border-[var(--river)] !text-[var(--river)]",
  probable: "border-solid border-[var(--hairline)] !text-[var(--ink-soft)]",
  possible: "border-dashed border-[var(--violet)] !text-[var(--violet)]",
  unproven: "border-dotted border-[var(--violet)] !text-[var(--violet)]",
};

export function ProofBadge({
  level,
  className = "",
}: {
  level: ShownLevel;
  className?: string;
}) {
  return (
    <span
      className={`eyebrow inline-block rounded-full border bg-[var(--paper-raised)] px-1.5 !text-[0.6rem] !tracking-[0.08em] ${STYLE[level]} ${className}`}
    >
      <span className="sr-only">Proof level: </span>
      {LEVEL_LABELS[level]}
    </span>
  );
}

/** Line style for each level, shared by the diagram and the legend. */
export const LINE_STYLE: Record<
  ShownLevel,
  { stroke: string; opacity: number; width: number; dash?: string }
> = {
  proven: { stroke: "var(--river)", opacity: 0.85, width: 0.1 },
  probable: { stroke: "var(--river)", opacity: 0.55, width: 0.08 },
  possible: { stroke: "var(--violet)", opacity: 1, width: 0.09, dash: "0.35 0.25" },
  unproven: { stroke: "var(--violet)", opacity: 1, width: 0.09, dash: "0.08 0.22" },
};

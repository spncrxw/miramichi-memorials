import type { ShownLevel } from "@/lib/family";
import { LINE_STYLE, ProofBadge } from "@/components/family/ProofBadge";

/**
 * What each proof level means, in plain words — shared by the family pages.
 * The levels follow the Genealogical Proof Standard used by genealogists.
 */
const MEANINGS: { level: ShownLevel | "disproven"; text: string }[] = [
  {
    level: "proven",
    text: "Stated outright by two or more independent records — two obituaries, or an obituary and a public record — with nothing found against it.",
  },
  {
    level: "probable",
    text: "Stated outright in one obituary, with nothing found against it. Most links start here.",
  },
  {
    level: "possible",
    text: "Suggested but never stated — grandchildren placed with a parent by surname alone, or two notices naming someone with the same name. A lead to check, not a fact.",
  },
  {
    level: "unproven",
    text: "Some evidence points the other way, or what supports it is too thin to weigh. Shown so it can be checked, not relied on.",
  },
  {
    level: "disproven",
    text: "The evidence shows the link is wrong. It stays in our records but is never drawn or listed.",
  },
];

function Sample({ level }: { level: ShownLevel }) {
  const s = LINE_STYLE[level];
  return (
    <svg aria-hidden="true" width="40" height="14" viewBox="0 0 2.5 0.875" className="shrink-0">
      <path
        d="M0.1 0.44H2.4"
        stroke={s.stroke}
        strokeOpacity={s.opacity}
        strokeWidth={s.width}
        strokeDasharray={s.dash}
        strokeLinecap={level === "unproven" ? "round" : undefined}
      />
    </svg>
  );
}

export function ProofLegend({ className = "" }: { className?: string }) {
  return (
    <section
      aria-labelledby="proof-legend-heading"
      className={`text-[0.95rem] leading-relaxed text-[var(--ink-soft)] ${className}`}
    >
      <h3 id="proof-legend-heading" className="eyebrow eyebrow-bronze pb-2">
        How sure is each link?
      </h3>
      <p className="pb-3">
        Every relationship carries one of five proof levels. On a person&rsquo;s
        page, open <strong className="font-medium text-[var(--ink)]">Sources</strong>{" "}
        under any relative to see the notices and records behind the link,
        including any that point the other way.
      </p>
      <dl className="divide-y divide-[var(--hairline)]/70 border-y border-[var(--hairline)]">
        {MEANINGS.map(({ level, text }) => (
          <div key={level} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:gap-4">
            <dt className="flex w-36 shrink-0 items-center gap-2">
              {level === "disproven" ? (
                <>
                  <span className="w-10 shrink-0 text-center text-[0.8rem]" aria-hidden="true">
                    —
                  </span>
                  <span className="eyebrow !text-[0.66rem]">Disproven</span>
                </>
              ) : (
                <>
                  <Sample level={level} />
                  <ProofBadge level={level} />
                </>
              )}
            </dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <p className="pt-3">
        Possible and unproven links are drawn with dashed violet lines. Until a
        link has been checked, an automatic match counts as probable and an
        uncertain one as possible.
      </p>
    </section>
  );
}

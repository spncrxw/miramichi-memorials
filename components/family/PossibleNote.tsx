/** What a dashed "possible match" link means — shared by the family pages. */
export function PossibleNote({ className = "" }: { className?: string }) {
  return (
    <div className={`flex gap-3 text-[0.95rem] leading-relaxed text-[var(--ink-soft)] ${className}`}>
      <svg aria-hidden="true" width="40" height="14" viewBox="0 0 40 14" className="mt-1.5 shrink-0">
        <path d="M1 7H39" stroke="var(--violet)" strokeWidth="1.6" strokeDasharray="5 3.5" />
      </svg>
      <p>
        <strong className="font-medium text-[var(--ink)]">Possible matches</strong> are drawn with
        dashed violet lines and labelled. They are links the obituaries suggest but
        don&rsquo;t settle — two notices may name someone with the same name who
        isn&rsquo;t the same person. Treat them as leads to check, not as fact.
      </p>
    </div>
  );
}

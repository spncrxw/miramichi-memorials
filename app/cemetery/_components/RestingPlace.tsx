import Link from "next/link";
import type { RestingPlace as Resting } from "@/lib/cemetery";

/**
 * A resting place as words: a link to the cemetery's page when it's known,
 * else the name as written or the status ("Cremated", "Interment later").
 */
export function RestingPlace({ resting }: { resting: Resting }) {
  return (
    <>
      {resting.href ? (
        <Link
          href={resting.href}
          className="text-[var(--river)] underline decoration-[var(--hairline)] underline-offset-4 hover:decoration-[var(--river)]"
        >
          {resting.text}
        </Link>
      ) : (
        resting.text
      )}
      {resting.note && <span className="text-[var(--ink-soft)]"> ({resting.note})</span>}
    </>
  );
}

import Link from "next/link";
import type { ObituaryRow } from "@/lib/db";
import { excerpt, fmtDate, yearRange } from "@/lib/format";
import { Portrait } from "@/components/Portrait";
import { portraitSrc } from "@/lib/images";

export function NoticeCard({ o, priority = false }: { o: ObituaryRow; priority?: boolean }) {
  const date = fmtDate(o.passing_date) ?? fmtDate(o.source_created_at);
  const years = yearRange(o.birth_date, o.passing_date);
  return (
    <Link
      href={`/obituary/${o.id}`}
      className="notice-card flex flex-col overflow-hidden no-underline"
    >
      <div className="portrait-tone relative aspect-[4/5] w-full overflow-hidden border-b border-[var(--hairline)]">
        <Portrait
          name={o.name}
          imageUrl={portraitSrc(o, "mmcard")}
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          priority={priority}
        />
      </div>
      <div className="flex grow flex-col gap-1.5 p-4">
        {date && <span className="eyebrow">{date}</span>}
        <h3 className="display text-xl leading-snug">
          {o.name}
          {years && (
            <span className="display block pt-0.5 text-[0.95rem] italic text-[var(--ink-soft)]">
              {years}
            </span>
          )}
        </h3>
        {o.body_text && (
          <p className="text-[0.95rem] leading-normal text-[var(--ink-soft)]">
            {excerpt(o.body_text, 110)}
          </p>
        )}
        <span className="eyebrow eyebrow-bronze mt-auto pt-2">
          {o.funeral_home}
        </span>
      </div>
    </Link>
  );
}

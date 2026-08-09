import Link from "next/link";
import type { ObituaryRow } from "@/lib/db";
import { excerpt, fmtDate } from "@/lib/format";
import { Portrait } from "@/components/Portrait";

export function NoticeCard({ o }: { o: ObituaryRow }) {
  const date = fmtDate(o.passing_date) ?? fmtDate(o.source_created_at);
  return (
    <Link
      href={`/obituary/${o.id}`}
      className="notice-card flex flex-col overflow-hidden no-underline"
    >
      <div className="relative aspect-[4/5] w-full overflow-hidden border-b border-[var(--hairline)]">
        <Portrait
          name={o.name}
          imageUrl={o.image_url}
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
        />
      </div>
      <div className="flex grow flex-col gap-1.5 p-4">
        {date && <span className="eyebrow">{date}</span>}
        <h3 className="display text-xl leading-snug">{o.name}</h3>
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

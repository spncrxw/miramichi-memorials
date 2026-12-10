import Link from "next/link";
import type { PersonRow } from "@/lib/family";
import { parseNicknames } from "@/lib/family";
import { lifeYears } from "@/components/family/format";

/** One person in a search or surname listing. */
export function PersonResult({ p }: { p: PersonRow }) {
  const years = lifeYears(p);
  const nicknames = parseNicknames(p);
  const details: string[] = [];
  if (p.maiden_name && p.maiden_name !== p.surname) details.push(`née ${p.maiden_name}`);
  if (nicknames.length) details.push(`known as ${nicknames.join(", ")}`);
  if (p.residence) details.push(`of ${p.residence}`);
  return (
    <li>
      <Link
        href={`/person/${p.id}`}
        className="notice-card flex h-full flex-col gap-1 px-4 py-3 no-underline"
      >
        <span className="display text-lg leading-snug text-[var(--ink)]">{p.display_name}</span>
        {years && <span className="display text-[0.95rem] italic text-[var(--ink-soft)]">{years}</span>}
        {details.length > 0 && (
          <span className="text-[0.92rem] leading-snug text-[var(--ink-soft)]">{details.join(" · ")}</span>
        )}
        {p.obituary_id && (
          <span className="eyebrow eyebrow-bronze mt-auto pt-1 !text-[0.66rem]">Has an obituary</span>
        )}
      </Link>
    </li>
  );
}

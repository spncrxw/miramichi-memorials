import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RiverLine } from "@/components/RiverLine";
import { Portrait } from "@/components/Portrait";
import { getObituary } from "@/lib/db";
import { excerpt, fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const o = getObituary(id);
  if (!o) return { title: "Notice not found" };
  return {
    title: o.name,
    description:
      excerpt(o.body_text, 160) ?? `Obituary of ${o.name}, ${o.funeral_home}.`,
  };
}

export default async function ObituaryPage({ params }: Props) {
  const { id } = await params;
  const o = getObituary(id);
  if (!o) notFound();

  const passing = fmtDate(o.passing_date);
  const funeral = fmtDate(o.funeral_date);
  const posted = fmtDate(o.source_created_at);

  const serviceDetails: { label: string; value: string }[] = [];
  if (o.service_location)
    serviceDetails.push({ label: "Service", value: o.service_location });
  if (funeral)
    serviceDetails.push({
      label: "Date",
      value: funeral + (o.funeral_time ? `, ${o.funeral_time}` : ""),
    });
  if (o.visitation) serviceDetails.push({ label: "Visitation", value: o.visitation });
  if (o.resting) serviceDetails.push({ label: "Resting", value: o.resting });

  return (
    <article className="mx-auto max-w-3xl pt-6">
      <Link href="/" className="eyebrow no-underline hover:underline">
        ← All notices
      </Link>

      <div className="flex flex-col gap-8 pt-8 sm:flex-row">
        <div className="mx-auto w-56 shrink-0 sm:mx-0 sm:w-60">
          <div className="notice-card relative aspect-[4/5] overflow-hidden">
            <Portrait
              name={o.name}
              imageUrl={o.image_url}
              sizes="(max-width: 640px) 224px, 240px"
              priority
            />
          </div>
        </div>

        <header className="grow text-center sm:pt-2 sm:text-left">
          <p className="eyebrow eyebrow-bronze pb-3">{o.funeral_home}</p>
          <h1 className="display text-4xl leading-tight sm:text-5xl">{o.name}</h1>
          {passing && (
            <p className="display pt-4 text-xl italic text-[var(--ink-soft)]">
              Passed {passing}
            </p>
          )}
          {!passing && posted && (
            <p className="display pt-4 text-xl italic text-[var(--ink-soft)]">
              Notice posted {posted}
            </p>
          )}

          {serviceDetails.length > 0 && (
            <dl className="mx-auto mt-6 max-w-md border-t border-[var(--hairline)] text-left sm:mx-0">
              {serviceDetails.map((d) => (
                <div
                  key={d.label}
                  className="flex gap-4 border-b border-[var(--hairline)] py-2.5"
                >
                  <dt className="eyebrow w-24 shrink-0 pt-1">{d.label}</dt>
                  <dd className="text-[0.98rem]">{d.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </header>
      </div>

      {o.body_html ? (
        <div
          className="prose-obit pt-10"
          dangerouslySetInnerHTML={{ __html: o.body_html }}
        />
      ) : (
        <p className="prose-obit pt-10 italic text-[var(--ink-soft)]">
          The full notice is available on the funeral home&rsquo;s website.
        </p>
      )}

      <RiverLine className="mt-12 opacity-80" stroke="var(--bronze)" />

      <footer className="pt-6 pb-4 text-center">
        {o.source_url && (
          <a
            href={o.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="display text-lg italic text-[var(--river)] underline"
          >
            Visit {o.funeral_home} to offer condolences →
          </a>
        )}
        <p className="eyebrow pt-4">
          Notice gathered from {o.funeral_home}
          {posted ? ` · posted ${posted}` : ""}
        </p>
      </footer>
    </article>
  );
}

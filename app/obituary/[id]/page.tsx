import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RiverLine } from "@/components/RiverLine";
import { FloralSpray, GarlandDivider } from "@/components/Flora";
import { ShareNotice } from "@/components/ShareNotice";
import { Portrait } from "@/components/Portrait";
import { RestingPlace } from "@/app/cemetery/_components/RestingPlace";
import { describeResting, getBurial } from "@/lib/cemetery";
import { getObituary } from "@/lib/db";
import { getPersonIdForObituary } from "@/lib/family";
import { firstParagraphText } from "@/lib/clean";
import { excerpt, fmtDate } from "@/lib/format";
import { jsonLd, siteName, siteUrl } from "@/lib/site";
import { portraitSrc } from "@/lib/images";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const o = await getObituary(id);
  if (!o) return { title: "Notice not found" };
  const description =
    excerpt(o.body_text, 160) ?? `Obituary of ${o.name}, ${o.funeral_home}.`;
  return {
    title: `${o.name} — Obituary`,
    description,
    alternates: { canonical: `/obituary/${o.id}` },
    openGraph: {
      title: `${o.name} — Obituary`,
      description,
      type: "article",
      url: `/obituary/${o.id}`,
      publishedTime: o.source_created_at ?? undefined,
    },
  };
}

export default async function ObituaryPage({ params }: Props) {
  const { id } = await params;
  const o = await getObituary(id);
  if (!o) notFound();
  // The subject's page in the family tree, when the tree has them.
  const [personId, burial] = await Promise.all([
    getPersonIdForObituary(o.id).catch(() => null),
    getBurial(o.id).catch(() => null),
  ]);
  const resting = describeResting(burial);

  const born = fmtDate(o.birth_date);
  const passing = fmtDate(o.passing_date);
  const funeral = fmtDate(o.funeral_date);
  const posted = fmtDate(o.source_created_at);

  const lifeLine =
    born && passing
      ? `${born} — ${passing}`
      : passing
        ? `Passed ${passing}`
        : posted
          ? `Notice posted ${posted}`
          : null;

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

  const articleLd = jsonLd({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `Obituary of ${o.name}`,
    description: excerpt(o.body_text, 160) ?? undefined,
    datePublished: o.source_created_at ?? undefined,
    dateModified: o.last_synced_at,
    mainEntityOfPage: `${siteUrl}/obituary/${o.id}`,
    image: portraitSrc(o, "mmportrait") ?? `${siteUrl}/obituary/${o.id}/opengraph-image`,
    publisher: { "@type": "Organization", name: siteName, url: siteUrl },
    about: {
      "@type": "Person",
      name: o.name,
      birthDate: o.birth_date ?? undefined,
      deathDate: o.passing_date ?? undefined,
    },
  });

  return (
    <article className="mx-auto max-w-3xl pt-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: articleLd }}
      />
      {/* On paper the site chrome is gone — this line says where it came from. */}
      <p className="print-only eyebrow pb-8 text-center">
        Miramichi Memorials · Where the river remembers its people
      </p>

      <div className="no-print flex items-center justify-between">
        <Link href="/" className="eyebrow no-underline hover:underline">
          ← All notices
        </Link>
        <ShareNotice
          title={`Obituary of ${o.name} — Miramichi Memorials`}
          url={`${siteUrl}/obituary/${o.id}`}
          variant="compact"
        />
      </div>

      <div className="flex flex-col gap-8 pt-8 sm:flex-row sm:gap-10">
        <div className="mx-auto w-52 shrink-0 pt-2 sm:mx-0 sm:w-56">
          <div className="portrait-frame">
            <div className="portrait-tone notice-card relative aspect-[4/5] overflow-hidden">
              <Portrait
                name={o.name}
                imageUrl={portraitSrc(o, "mmportrait")}
                sizes="(max-width: 640px) 208px, 224px"
                priority
              />
            </div>
          </div>
        </div>

        <header className="grow text-center sm:pt-2 sm:text-left">
          <p className="eyebrow eyebrow-bronze pb-3">{o.funeral_home}</p>
          <h1 className="display text-4xl leading-tight sm:text-5xl">{o.name}</h1>
          {lifeLine && (
            <p className="display pt-4 text-xl italic text-[var(--ink-soft)]">
              {lifeLine}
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

          {resting && (
            <p className="pt-4 text-[0.92rem] text-[var(--ink-soft)]">
              <span className="eyebrow pr-2">Resting place</span>
              <RestingPlace resting={resting} />
            </p>
          )}

          {personId && (
            <p className="no-print pt-5">
              <Link
                href={`/person/${personId}`}
                className="eyebrow eyebrow-bronze underline decoration-[var(--hairline)] underline-offset-4 hover:decoration-[var(--bronze)]"
              >
                Family tree →
              </Link>
            </p>
          )}
        </header>
      </div>

      {o.body_html ? (
        <div
          // The drop cap only suits a proper opening paragraph, not short
          // "In Loving Memory of…" headline lines.
          className={`prose-obit pt-10 ${firstParagraphText(o.body_html).length > 80 ? "drop-cap" : ""}`}
          dangerouslySetInnerHTML={{ __html: o.body_html }}
        />
      ) : (
        <div className="pt-10 text-center">
          <p className="prose-obit italic text-[var(--ink-soft)]">
            The family shared this notice as an announcement. The full obituary,
            if one was published, is on the funeral home&rsquo;s website.
          </p>
        </div>
      )}

      {/* wildflowers gathered at the foot of the notice */}
      <div className="relative">
        <div className="no-print pointer-events-none absolute -left-40 -top-24 hidden opacity-70 xl:block">
          <FloralSpray height={150} />
        </div>
        <div className="no-print pointer-events-none absolute -right-40 -top-24 hidden opacity-70 xl:block">
          <FloralSpray height={150} flip />
        </div>
        <GarlandDivider className="mt-12" />
        <ShareNotice
          title={`Obituary of ${o.name} — Miramichi Memorials`}
          url={`${siteUrl}/obituary/${o.id}`}
          storyImagePath={`/obituary/${o.id}/story-image`}
          variant="full"
        />
        <RiverLine className="mt-8 opacity-70" stroke="var(--bronze)" />
      </div>

      <footer className="pt-6 pb-4 text-center">
        {o.source_url && (
          <a
            href={o.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="no-print display text-lg italic text-[var(--river)] underline"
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

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { GarlandDivider, VioletSprig } from "@/components/Flora";
import { RiverLine } from "@/components/RiverLine";
import { lifeYears } from "@/components/family/format";
import {
  getCemeteryBySlug,
  listInterments,
  parseAliases,
  surnameLetter,
  type Interment,
} from "@/lib/cemetery";
import { jsonLd, siteName, siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ slug: string }>;
}

/** One lookup per request, shared by the metadata and the page. */
const loadCemetery = cache((slug: string) =>
  /^[a-z0-9-]{1,120}$/.test(slug) ? getCemeteryBySlug(slug) : Promise.resolve(null)
);

function place(c: { name: string; community: string | null }): string {
  return c.community ? `${c.name}, ${c.community}` : c.name;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const c = await loadCemetery(slug);
  if (!c) return { title: "Cemetery not found" };
  const title = `${place(c)} — Resting place`;
  const n = Number(c.burial_count);
  const description = `${n.toLocaleString("en-CA")} ${n === 1 ? "person" : "people"} known to rest at ${place(
    c
  )}, from Miramichi obituaries.`;
  return {
    title,
    description,
    alternates: { canonical: `/cemetery/${c.slug}` },
    openGraph: { title, description, url: `/cemetery/${c.slug}` },
  };
}

function years(i: Interment): string | null {
  return lifeYears({ birth_date: i.birth_date, death_date: i.death_date, is_deceased: 1 });
}

export default async function CemeteryPage({ params }: Props) {
  const { slug } = await params;
  const c = await loadCemetery(slug);
  if (!c) notFound();

  const people = await listInterments(c.id);
  const aliases = parseAliases(c).slice(0, 8);

  const byLetter = new Map<string, Interment[]>();
  for (const p of people) {
    const l = surnameLetter(p.surname);
    const list = byLetter.get(l) ?? [];
    list.push(p);
    byLetter.set(l, list);
  }
  const letters = [...byLetter.keys()];
  const later = people.filter((p) => p.status === "later").length;

  const ld = jsonLd({
    "@context": "https://schema.org",
    "@type": "Cemetery",
    name: c.name,
    url: `${siteUrl}/cemetery/${c.slug}`,
    address: c.community
      ? { "@type": "PostalAddress", addressLocality: c.community, addressRegion: "NB", addressCountry: "CA" }
      : undefined,
    isPartOf: { "@type": "WebSite", name: siteName, url: siteUrl },
  });

  return (
    <article className="mx-auto max-w-4xl pt-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />

      <nav aria-label="Breadcrumb" className="no-print flex flex-wrap items-center gap-x-5 gap-y-1">
        <Link href="/cemeteries" className="eyebrow no-underline hover:underline">
          ← Cemeteries
        </Link>
        <Link href="/family-tree" className="eyebrow no-underline hover:underline">
          Family tree
        </Link>
        <Link href="/" className="eyebrow no-underline hover:underline">
          All notices
        </Link>
      </nav>

      <header className="mx-auto max-w-2xl pt-8 text-center">
        <div className="flex justify-center pb-3" aria-hidden="true">
          <span className="sway-2">
            <VioletSprig size={36} />
          </span>
        </div>
        <p className="eyebrow eyebrow-bronze pb-3">Resting place</p>
        <h1 className="display text-4xl leading-tight sm:text-5xl">{c.name}</h1>
        {c.community && (
          <p className="display pt-3 text-xl italic text-[var(--ink-soft)]">{c.community}</p>
        )}
        <p className="pt-5 text-[1.02rem] leading-relaxed text-[var(--ink-soft)]">
          {people.length === 0
            ? "No one in the notices is linked to this cemetery yet."
            : `${people.length.toLocaleString("en-CA")} ${
                people.length === 1 ? "person" : "people"
              } in these notices ${people.length === 1 ? "is" : "are"} known to rest here${
                later ? `, ${later.toLocaleString("en-CA")} of them with interment at a later date` : ""
              }.`}
        </p>
        {aliases.length > 0 && (
          <p className="pt-2 text-[0.92rem] leading-relaxed text-[var(--ink-soft)]">
            Also written as {aliases.map((a, i) => (
              <span key={a}>
                {i > 0 && (i === aliases.length - 1 ? " and " : ", ")}
                <span className="italic">{a}</span>
              </span>
            ))}
            .
          </p>
        )}
      </header>

      <RiverLine className="mx-auto mt-8 max-w-3xl opacity-70" stroke="var(--bronze)" />

      {people.length > 0 && (
        <section aria-labelledby="people-heading" className="pt-6">
          <h2 id="people-heading" className="sr-only">
            People resting here, by surname
          </h2>
          {letters.length > 1 && (
            <nav
              aria-label="Jump to surnames starting with"
              className="no-print border-y border-[var(--hairline)] py-2.5 text-center"
            >
              <ul className="flex flex-wrap justify-center gap-x-0.5 gap-y-1">
                {letters.map((l) => (
                  <li key={l}>
                    <a href={`#letter-${l === "#" ? "other" : l}`} className="year-link">
                      {l}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          {letters.map((l) => (
            <section
              key={l}
              id={`letter-${l === "#" ? "other" : l}`}
              aria-labelledby={`h-letter-${l === "#" ? "other" : l}`}
              className="scroll-mt-6 pt-8"
            >
              <h3
                id={`h-letter-${l === "#" ? "other" : l}`}
                className="display border-b border-[var(--hairline)] pb-1 text-2xl italic text-[var(--bronze)]"
              >
                {l}
              </h3>
              <ul className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                {byLetter.get(l)!.map((p) => {
                  const y = years(p);
                  return (
                    <li
                      key={p.obituary_id}
                      className="flex items-baseline justify-between gap-3 border-b border-[var(--hairline)]/60 py-2.5"
                    >
                      <Link
                        href={p.person_id ? `/person/${p.person_id}` : `/obituary/${p.obituary_id}`}
                        className="display text-lg leading-snug text-[var(--ink)] underline decoration-[var(--hairline)] underline-offset-4 hover:decoration-[var(--river)]"
                      >
                        {p.name}
                        <span className="sr-only">
                          {p.person_id ? " (family tree)" : " (obituary)"}
                        </span>
                      </Link>
                      <span className="shrink-0 text-right text-[0.92rem] text-[var(--ink-soft)]">
                        {y && <span className="display italic">{y}</span>}
                        {p.status === "later" && (
                          <span className="block text-[0.8rem]">interment later</span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </section>
      )}

      <footer className="mx-auto max-w-2xl pt-12 pb-4 text-center">
        <GarlandDivider className="mb-6" />
        <p className="text-[0.92rem] leading-relaxed text-[var(--ink-soft)]">
          Resting places are read automatically from the obituaries in this
          archive, and the different ways a cemetery is written are matched up
          by machine. Someone may be missing or misplaced — the notices
          themselves are the record. Names link to the person’s family tree
          when they are in it, and otherwise to their obituary.
        </p>
      </footer>
    </article>
  );
}

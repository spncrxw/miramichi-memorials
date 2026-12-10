import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, type ReactNode } from "react";
import { RestingPlace } from "@/app/cemetery/_components/RestingPlace";
import { GarlandDivider } from "@/components/Flora";
import { Portrait } from "@/components/Portrait";
import { RiverLine } from "@/components/RiverLine";
import { FamilyTree } from "@/components/family/FamilyTree";
import { ProofLegend } from "@/components/family/ProofLegend";
import { RelativesList } from "@/components/family/RelativesList";
import {
  firstName,
  fmtPartialDate,
  LEVEL_LABELS,
  lifeYears,
} from "@/components/family/format";
import {
  getFamilyView,
  getObituaryTitles,
  getOwnObituary,
  getRelationshipEvidence,
  listPersonObituaries,
  parseNicknames,
  relIdsOf,
  SHOWN_LEVELS,
  type FamilyView,
} from "@/lib/family";
import { describeResting, getBurial } from "@/lib/cemetery";
import { fmtDate } from "@/lib/format";
import { portraitSrc } from "@/lib/images";
import { jsonLd, siteName, siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }>;
}

/** One family lookup per request, shared by the metadata and the page. */
const loadView = cache((id: string) => getFamilyView(id));

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** "Son of Angus and Flora MacTavish; married Marie Savoie; 7 children." Proven and probable links only. */
function summary(view: FamilyView): string {
  const parts: string[] = [];
  const confirmed = <T extends { possible: boolean }>(xs: T[]) => xs.filter((x) => !x.possible);
  const parents = confirmed(view.parents).filter((p) => !p.qualifier);
  if (parents.length) {
    const word =
      view.person.sex === "M" ? "Son" : view.person.sex === "F" ? "Daughter" : "Child";
    parts.push(`${word} of ${listNames(parents.map((p) => p.person.display_name))}`);
  }
  const spouses = confirmed(view.spouses).filter((s) => s.qualifier !== "former");
  if (spouses.length) {
    parts.push(
      `${spouses[0].qualifier === "partner" ? "partner of" : "married"} ${listNames(
        spouses.map((s) => s.person.display_name)
      )}`
    );
  }
  const kids = confirmed(view.children).filter((c) => c.qualifier !== "step").length;
  if (kids) parts.push(`${kids} ${kids === 1 ? "child" : "children"}`);
  return parts.join("; ");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const view = await loadView(id);
  if (!view) return { title: "Person not found" };
  const p = view.person;
  const years = lifeYears(p);
  const title = `${p.display_name}${years ? ` (${years})` : ""} — Family tree`;
  const about = summary(view);
  const description = `${about ? `${about}. ` : ""}Family tree of ${p.display_name}${
    p.residence ? ` of ${p.residence}` : ""
  }, pieced together from Miramichi obituaries.`;
  return {
    title,
    description,
    alternates: { canonical: `/person/${p.id}` },
    openGraph: {
      title,
      description,
      type: "profile",
      url: `/person/${p.id}`,
    },
  };
}

export default async function PersonPage({ params }: Props) {
  const { id } = await params;
  const view = await loadView(id);
  if (!view) notFound();
  const p = view.person;

  const all = [
    ...view.grandparents,
    ...view.parents,
    ...view.spouses,
    ...view.siblings,
    ...view.children,
    ...view.grandchildren,
  ];
  // Sources for every link shown: evidence rows where the pipeline has
  // written them, else the obituaries the resolver read the link from.
  const readFrom = all.flatMap((r) => r.links.flatMap((l) => l.obituaryIds));

  const [mentions, own, obituaryTitles, evidence, burial] = await Promise.all([
    listPersonObituaries(p.id),
    p.obituary_id ? getOwnObituary(p.obituary_id) : Promise.resolve(null),
    getObituaryTitles(readFrom),
    getRelationshipEvidence(relIdsOf(all)),
    p.obituary_id ? getBurial(p.obituary_id).catch(() => null) : Promise.resolve(null),
  ]);
  const names = new Map([p, ...all.map((r) => r.person)].map((x) => [x.id, x.display_name]));
  const resting = describeResting(burial);
  const portrait = own ? portraitSrc(own, "mmportrait") : null;
  const named = mentions.filter((m) => m.role === "mentioned");

  const nicknames = parseNicknames(p);
  const born = fmtPartialDate(p.birth_date);
  const died = fmtPartialDate(p.death_date);
  const facts: { label: string; value: ReactNode }[] = [];
  if (born || p.birth_place)
    facts.push({ label: "Born", value: [born, p.birth_place].filter(Boolean).join(", ") });
  if (died || p.death_place)
    facts.push({ label: "Died", value: [died, p.death_place].filter(Boolean).join(", ") });
  else if (p.is_deceased === 1) facts.push({ label: "Died", value: "Date not recorded" });
  if (p.maiden_name && p.maiden_name !== p.surname)
    facts.push({ label: "Born as", value: `${p.given_names ?? ""} ${p.maiden_name}`.trim() });
  if (nicknames.length) facts.push({ label: "Known as", value: nicknames.join(", ") });
  if (p.residence) facts.push({ label: "Lived in", value: p.residence });
  if (resting) facts.push({ label: "Resting place", value: <RestingPlace resting={resting} /> });

  const lifeLine =
    born && died ? `${born} — ${died}` : died ? `Died ${died}` : born ? `Born ${born}` : null;
  const hasRelatives = all.length > 0;
  const levelCounts = SHOWN_LEVELS.map((level) => ({
    level,
    n: all.filter((r) => r.level === level).length,
  })).filter((c) => c.n > 0);
  const first = firstName(p);

  const personLd = jsonLd({
    "@context": "https://schema.org",
    "@type": "Person",
    name: p.display_name,
    givenName: p.given_names ?? undefined,
    familyName: p.surname ?? undefined,
    alternateName: nicknames.length ? nicknames : undefined,
    birthDate: p.birth_date ?? undefined,
    deathDate: p.death_date ?? undefined,
    url: `${siteUrl}/person/${p.id}`,
    // Only proven or probable, direct links go into structured data.
    parent: view.parents
      .filter((r) => !r.possible && !r.qualifier)
      .map((r) => ({ "@type": "Person", name: r.person.display_name, url: `${siteUrl}/person/${r.person.id}` })),
    spouse: view.spouses
      .filter((r) => !r.possible && !r.qualifier)
      .map((r) => ({ "@type": "Person", name: r.person.display_name, url: `${siteUrl}/person/${r.person.id}` })),
    children: view.children
      .filter((r) => !r.possible && !r.qualifier)
      .map((r) => ({ "@type": "Person", name: r.person.display_name, url: `${siteUrl}/person/${r.person.id}` })),
    subjectOf: own
      ? { "@type": "Article", name: `Obituary of ${own.name}`, url: `${siteUrl}/obituary/${own.id}` }
      : undefined,
    isPartOf: { "@type": "WebSite", name: siteName, url: siteUrl },
  });

  return (
    <article className="mx-auto max-w-5xl pt-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: personLd }} />

      <nav aria-label="Breadcrumb" className="no-print flex flex-wrap items-center gap-x-5 gap-y-1">
        <Link href="/family-tree" className="eyebrow no-underline hover:underline">
          ← Family tree
        </Link>
        <Link href="/" className="eyebrow no-underline hover:underline">
          All notices
        </Link>
      </nav>

      <header className="mx-auto flex max-w-3xl flex-col gap-8 pt-8 sm:flex-row sm:gap-10">
        {portrait && own && (
          <div className="mx-auto w-40 shrink-0 pt-2 sm:mx-0 sm:w-44">
            <div className="portrait-frame">
              <div className="portrait-tone notice-card relative aspect-[4/5] overflow-hidden">
                <Portrait name={p.display_name} imageUrl={portrait} sizes="176px" priority />
              </div>
            </div>
          </div>
        )}
        <div className={`grow text-center ${portrait ? "sm:text-left" : ""}`}>
          <p className="eyebrow eyebrow-bronze pb-3">Family tree</p>
          <h1 className="display text-4xl leading-tight sm:text-5xl">{p.display_name}</h1>
          {lifeLine && (
            <p className="display pt-3 text-xl italic text-[var(--ink-soft)]">{lifeLine}</p>
          )}
          {facts.length > 0 && (
            <dl
              className={`mx-auto mt-6 max-w-md border-t border-[var(--hairline)] text-left ${
                portrait ? "sm:mx-0" : ""
              }`}
            >
              {facts.map((f) => (
                <div key={f.label} className="flex gap-4 border-b border-[var(--hairline)] py-2.5">
                  <dt className="eyebrow w-24 shrink-0 pt-1">{f.label}</dt>
                  <dd className="text-[0.98rem]">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {own && (
            <p className="pt-5">
              <Link
                href={`/obituary/${own.id}`}
                className="display text-lg italic text-[var(--river)] underline"
              >
                {`Read ${first}’s obituary →`}
              </Link>
            </p>
          )}
        </div>
      </header>

      <RiverLine className="mx-auto mt-10 max-w-3xl opacity-70" stroke="var(--bronze)" />

      <section aria-labelledby="family-heading" className="pt-8">
        <h2 id="family-heading" className="display pb-1 text-center text-2xl italic">
          {`${first}’s family`}
        </h2>
        {hasRelatives ? (
          <>
            <p className="mx-auto max-w-2xl pb-5 text-center text-[0.95rem] text-[var(--ink-soft)]">
              The arrows on a card open more generations: parents above, children
              and their spouses below. Select a name to re-centre the tree on that
              person. The tree is pieced together automatically from obituaries, so
              it can be incomplete or mistaken.
            </p>
            <FamilyTree view={view} />
            <ProofLegend className="mx-auto mt-6 max-w-2xl" />

            <h2 id="relatives-heading" className="eyebrow pt-12 pb-4 text-center">
              Relatives by relation
            </h2>
            <RelativesList view={view} sources={{ evidence, obituaryTitles, names }} />
          </>
        ) : (
          <p className="mx-auto max-w-xl py-6 text-center text-[var(--ink-soft)]">
            No relatives are linked to {first} yet. As more obituaries are read,
            family members named in them will appear here.
          </p>
        )}
      </section>

      {(own || named.length > 0) && (
        <section aria-labelledby="notices-heading" className="mx-auto max-w-3xl pt-12">
          <GarlandDivider className="mb-8" />
          <h2 id="notices-heading" className="display pb-4 text-center text-2xl italic">
            In the notices
          </h2>
          <ul className="divide-y divide-[var(--hairline)] border-y border-[var(--hairline)]">
            {mentions.map((m) => {
              const date = fmtDate(m.passing_date) ?? fmtDate(m.source_created_at);
              return (
                <li key={`${m.obituary_id}-${m.role}`} className="py-3">
                  <Link
                    href={`/obituary/${m.obituary_id}`}
                    className="display text-lg text-[var(--ink)] underline decoration-[var(--hairline)] hover:decoration-[var(--river)]"
                  >
                    {m.role === "subject" ? `${first}’s own obituary` : `Obituary of ${m.name}`}
                  </Link>
                  <p className="text-[0.92rem] text-[var(--ink-soft)]">
                    {m.role === "mentioned" && m.relation
                      ? `Named as “${m.relation}”`
                      : m.role === "mentioned"
                        ? "Named in this notice"
                        : m.funeral_home}
                    {date ? ` · ${date}` : ""}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <footer className="mx-auto max-w-2xl pt-12 pb-4 text-center">
        <p className="text-[0.92rem] leading-relaxed text-[var(--ink-soft)]">
          This family tree is built automatically by reading the obituaries in
          this archive. Names, dates and links can be wrong or missing — the
          notices themselves are the record.
          {hasRelatives && (
            <>
              {" "}
              Relationships shown: {all.length} (
              {levelCounts
                .map((c) => `${c.n} ${LEVEL_LABELS[c.level].toLowerCase()}`)
                .join(", ")}
              ).
            </>
          )}
        </p>
      </footer>
    </article>
  );
}

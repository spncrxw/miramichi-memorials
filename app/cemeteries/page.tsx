import type { Metadata } from "next";
import Link from "next/link";
import { VioletSprig } from "@/components/Flora";
import { listCemeteries, type CemeterySummary } from "@/lib/cemetery";
import { siteName } from "@/lib/site";

export const dynamic = "force-dynamic";

const description =
  "Cemeteries of the Miramichi and beyond, with everyone the obituaries say rests in each — grouped by community.";

export const metadata: Metadata = {
  title: "Cemeteries",
  description,
  alternates: { canonical: "/cemeteries" },
  openGraph: { title: `Cemeteries — ${siteName}`, description, url: "/cemeteries" },
};

const UNPLACED = "Place not recorded";

function anchor(community: string): string {
  return (
    "c-" +
    community
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
  );
}

export default async function CemeteriesPage() {
  const cemeteries = await listCemeteries().catch(() => [] as CemeterySummary[]);

  const groups = new Map<string, CemeterySummary[]>();
  for (const c of cemeteries) {
    const k = c.community ?? UNPLACED;
    const list = groups.get(k) ?? [];
    list.push(c);
    groups.set(k, list);
  }
  const communities = [...groups.keys()]
    .filter((k) => k !== UNPLACED)
    .sort((a, b) => a.localeCompare(b, "en-CA", { sensitivity: "base" }));
  if (groups.has(UNPLACED)) communities.push(UNPLACED);
  const people = cemeteries.reduce((n, c) => n + Number(c.burial_count), 0);

  return (
    <div>
      <section className="mx-auto max-w-2xl pt-6 pb-8 text-center">
        <nav aria-label="Breadcrumb" className="flex flex-wrap gap-x-5 gap-y-1 pb-6 text-left">
          <Link href="/" className="eyebrow no-underline hover:underline">
            ← All notices
          </Link>
          <Link href="/family-tree" className="eyebrow no-underline hover:underline">
            Family tree
          </Link>
        </nav>
        <div className="flex justify-center pb-3" aria-hidden="true">
          <span className="sway-2">
            <VioletSprig size={40} />
          </span>
        </div>
        <h2 className="display pb-3 text-3xl italic sm:text-[2.1rem]">Cemeteries</h2>
        <p className="pb-3 text-[1.02rem] leading-relaxed text-[var(--ink-soft)]">
          Where the people in these notices were laid to rest — the parish
          cemeteries along the river, the family and community burying grounds
          up its branches, and a few farther away.
        </p>
        <p className="text-[0.95rem] leading-relaxed text-[var(--ink-soft)]">
          Resting places are read{" "}
          <strong className="font-medium text-[var(--ink)]">automatically</strong> from
          the obituaries, so a cemetery may be missing, or one written two ways
          may appear twice.
        </p>
        {cemeteries.length > 0 && (
          <p className="eyebrow pt-4">
            {cemeteries.length.toLocaleString("en-CA")} cemeteries ·{" "}
            {people.toLocaleString("en-CA")} people
          </p>
        )}
      </section>

      {cemeteries.length === 0 ? (
        <div className="py-16 text-center">
          <p className="display text-2xl italic">The cemetery list is being gathered.</p>
          <p className="mx-auto max-w-xl pt-3 text-[var(--ink-soft)]">
            The obituaries are being read for where each person was laid to
            rest. Cemeteries will appear here as the work goes on.
          </p>
        </div>
      ) : (
        <>
          <nav
            aria-label="Jump to a community"
            className="mx-auto max-w-4xl border-y border-[var(--hairline)] py-3.5 text-center"
          >
            <span className="eyebrow eyebrow-bronze">Communities</span>
            <ul className="mt-1.5 flex flex-wrap justify-center gap-x-0.5 gap-y-1">
              {communities.map((k) => (
                <li key={k}>
                  <a href={`#${anchor(k)}`} className="year-link">
                    {k}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="mx-auto max-w-4xl columns-1 gap-10 pt-6 sm:columns-2">
            {communities.map((k) => (
              <section
                key={k}
                id={anchor(k)}
                aria-labelledby={`${anchor(k)}-h`}
                className="scroll-mt-6 break-inside-avoid pt-6"
              >
                <h3
                  id={`${anchor(k)}-h`}
                  className="display border-b border-[var(--hairline)] pb-1 text-2xl italic"
                >
                  {k}
                </h3>
                <ul>
                  {groups.get(k)!.map((c) => (
                    <li
                      key={c.slug}
                      className="flex items-baseline justify-between gap-3 border-b border-[var(--hairline)]/60 py-2"
                    >
                      <Link
                        href={`/cemetery/${c.slug}`}
                        className="text-[1.02rem] text-[var(--ink)] underline decoration-[var(--hairline)] underline-offset-4 hover:decoration-[var(--river)]"
                      >
                        {c.name}
                      </Link>
                      <span className="shrink-0 text-[0.88rem] text-[var(--ink-soft)]">
                        {Number(c.burial_count).toLocaleString("en-CA")}
                        <span className="sr-only">
                          {Number(c.burial_count) === 1 ? " person" : " people"}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

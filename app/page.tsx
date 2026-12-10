import Link from "next/link";
import { NoticeCard } from "@/components/NoticeCard";
import { Reveal } from "@/components/Reveal";
import { FloralSpray, VioletSprig } from "@/components/Flora";
import {
  archiveStats,
  listFuneralHomes,
  listObituaries,
  listYears,
} from "@/lib/db";
import { fmtTimestamp } from "@/lib/format";
import { lastSyncAt } from "@/lib/sync";
import { jsonLd, siteDescription, siteName, siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata = {
  title: {
    absolute: "Miramichi Memorials — Obituaries from Miramichi, New Brunswick",
  },
  alternates: { canonical: "/" },
  openGraph: {
    title: "Miramichi Memorials",
    description: siteDescription,
    url: "/",
  },
};

interface Search {
  q?: string;
  home?: string;
  year?: string;
  page?: string;
}

function pageHref(params: Search, page: number): string {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.home) sp.set("home", params.home);
  if (params.year) sp.set("year", params.year);
  if (page > 1) sp.set("page", String(page));
  const s = sp.toString();
  return s ? `/?${s}` : "/";
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const params = await searchParams;
  const q = params.q?.trim() || undefined;
  const home = params.home?.trim() || undefined;
  const year = /^\d{4}$/.test(params.year ?? "") ? Number(params.year) : undefined;
  const page = Math.max(1, Number(params.page) || 1);

  const [stats, result, homes, years, lastSyncIso] = await Promise.all([
    archiveStats(),
    listObituaries({ q, home, year, page, perPage: 24 }),
    listFuneralHomes(),
    listYears(),
    lastSyncAt(),
  ]);
  const lastSync = fmtTimestamp(lastSyncIso);
  const lastPage = Math.max(1, Math.ceil(result.total / result.perPage));
  const filtered = Boolean(q || home || year);

  const websiteLd = jsonLd({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: siteName,
    url: siteUrl,
    description: siteDescription,
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${siteUrl}/?q={query}` },
      "query-input": "required name=query",
    },
  });

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: websiteLd }}
      />
      {/* The page's one job: find a name — wildflowers on either bank. */}
      <section className="relative mx-auto max-w-2xl pt-6 pb-8 text-center">
        <div className="rise rise-4 pointer-events-none absolute -left-44 bottom-2 hidden opacity-80 lg:block">
          <FloralSpray height={185} />
        </div>
        <div className="rise rise-4 pointer-events-none absolute -right-44 bottom-2 hidden opacity-80 lg:block">
          <FloralSpray height={185} flip />
        </div>
        <div className="rise rise-2 flex justify-center pb-3">
          <span className="sway-2">
            <VioletSprig size={44} />
          </span>
        </div>
        <h2 className="display rise rise-2 pb-2 text-2xl italic sm:text-[1.7rem]">
          Where the river remembers its people.
        </h2>
        <p className="rise rise-3 pb-6 text-[0.98rem] text-[var(--ink-soft)]">
          A peaceful, ad-free place to remember loved ones — thoughtfully made,
          easy to read, and free for the whole community.
        </p>
        <form action="/" method="get" role="search" className="rise rise-3 flex gap-2">
          <label htmlFor="q" className="sr-only">
            Search obituaries by name
          </label>
          <input
            id="q"
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search by name…"
            autoComplete="off"
            className="display w-full rounded-md border border-[var(--hairline)] bg-[var(--paper-raised)] px-5 py-3.5 text-xl placeholder:text-[var(--ink-soft)]/60"
          />
          {home && <input type="hidden" name="home" value={home} />}
          <button
            type="submit"
            className="eyebrow shrink-0 cursor-pointer rounded-md border border-[var(--river)] bg-[var(--river)] px-6 !text-[var(--paper-raised)] transition-opacity hover:opacity-90"
          >
            Search
          </button>
        </form>
        <p className="rise rise-3 pt-3 text-[0.92rem] text-[var(--ink-soft)]">
          Or explore the <a href="/family-tree" className="underline underline-offset-2">family tree</a>{" "}
          and the <a href="/cemeteries" className="underline underline-offset-2">cemeteries</a>{" "}
          where loved ones rest.
        </p>

        <div className="rise rise-4 flex flex-wrap justify-center gap-2 pt-5">
          <FilterChip
            href={pageHref({ q, year: params.year }, 1)}
            active={!home}
            label="All homes"
          />
          {homes.map((h) => (
            <FilterChip
              key={h.funeral_home}
              href={pageHref({ q, home: h.funeral_home, year: params.year }, 1)}
              active={home === h.funeral_home}
              label={h.funeral_home.replace(/ (Ltd\.|& Crematorium)$/, "")}
            />
          ))}
        </div>
      </section>

      {/* The archive: browse by year, or by the communities along the river. */}
      {years.length > 1 && (
        <nav
          aria-label="Browse the archive"
          className="rise rise-5 mx-auto max-w-4xl border-y border-[var(--hairline)] py-3.5 text-center"
        >
          <span className="eyebrow eyebrow-bronze">From the archive</span>
          <div className="mt-1.5 flex flex-wrap justify-center gap-x-0.5 gap-y-1">
            {year && (
              <Link href={pageHref({ q, home }, 1)} className="year-link">
                All years
              </Link>
            )}
            {years.map((y) => (
              <Link
                key={y.year}
                href={pageHref({ q, home, year: y.year }, 1)}
                aria-current={year === Number(y.year) ? "true" : undefined}
                className="year-link"
                title={`${y.n.toLocaleString("en-CA")} notices`}
              >
                {y.year}
              </Link>
            ))}
          </div>
          <div className="mt-2 border-t border-[var(--hairline)]/60 pt-2">
            <span className="eyebrow mr-1">Communities</span>
            <div className="mt-1 flex flex-wrap justify-center gap-x-0.5 gap-y-1">
              {COMMUNITIES.map((c) => (
                <Link
                  key={c}
                  href={`/?q=${encodeURIComponent(c)}`}
                  aria-current={q === c ? "true" : undefined}
                  className="year-link"
                >
                  {c}
                </Link>
              ))}
            </div>
          </div>
        </nav>
      )}

      {stats.total === 0 ? (
        <div className="py-20 text-center">
          <p className="display text-2xl italic">The archive is being gathered.</p>
          <p className="pt-3 text-[var(--ink-soft)]">
            The first fetch from the funeral homes is underway — check back in a
            few minutes.
          </p>
        </div>
      ) : result.total === 0 ? (
        <div className="py-20 text-center">
          <p className="display text-2xl italic">
            No notices match {q ? <>&ldquo;{q}&rdquo;</> : "this filter"}.
          </p>
          <p className="pt-3 text-[var(--ink-soft)]">
            Try a shorter spelling — notices often list full or middle names.
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-baseline justify-between pt-8 pb-4">
            <p className="eyebrow">
              {filtered
                ? `${result.total.toLocaleString("en-CA")} notice${result.total === 1 ? "" : "s"}${year ? ` from ${year}` : " found"}`
                : "Recent notices"}
            </p>
            {lastSync && (
              <p className="eyebrow hidden sm:block">Updated {lastSync}</p>
            )}
          </div>
          <Reveal className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {result.rows.map((o, i) => (
              <NoticeCard key={o.id} o={o} priority={i < 4} />
            ))}
          </Reveal>

          {lastPage > 1 && (
            <nav
              aria-label="Pages"
              className="flex items-center justify-center gap-6 pt-10"
            >
              {page > 1 ? (
                <Link className="eyebrow underline" href={pageHref(params, page - 1)}>
                  ← Newer
                </Link>
              ) : (
                <span className="eyebrow opacity-40">← Newer</span>
              )}
              <span className="eyebrow">
                Page {page} of {lastPage.toLocaleString("en-CA")}
              </span>
              {page < lastPage ? (
                <Link className="eyebrow underline" href={pageHref(params, page + 1)}>
                  Older →
                </Link>
              ) : (
                <span className="eyebrow opacity-40">Older →</span>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}

/** The settlements along the river the archive serves — a local way in. */
const COMMUNITIES = [
  "Chatham",
  "Newcastle",
  "Douglastown",
  "Loggieville",
  "Nelson",
  "Renous",
  "Blackville",
  "Doaktown",
  "Rogersville",
  "Neguac",
  "Baie-Sainte-Anne",
];

function FilterChip({
  href,
  active,
  label,
}: {
  href: string;
  active: boolean;
  label: string;
}) {
  return (
    <Link
      href={href}
      className={`eyebrow rounded-full border px-3.5 py-1.5 no-underline transition-colors ${
        active
          ? "border-[var(--river)] bg-[var(--river)] !text-[var(--paper-raised)]"
          : "border-[var(--hairline)] bg-[var(--paper-raised)] hover:border-[var(--river)]"
      }`}
    >
      {label}
    </Link>
  );
}

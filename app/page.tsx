import Link from "next/link";
import { NoticeCard } from "@/components/NoticeCard";
import {
  archiveStats,
  listFuneralHomes,
  listObituaries,
  listYears,
} from "@/lib/db";
import { fmtTimestamp } from "@/lib/format";
import { lastSyncAt } from "@/lib/sync";
import { refreshAfterResponse } from "@/lib/refresh";

export const dynamic = "force-dynamic";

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
  refreshAfterResponse();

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

  return (
    <div>
      {/* The page's one job: find a name. */}
      <section className="mx-auto max-w-2xl pt-8 pb-8 text-center">
        <p className="display pb-6 text-lg italic text-[var(--ink-soft)]">
          Remembering the people of the Miramichi —{" "}
          {stats.total.toLocaleString("en-CA")} notices
          {stats.earliestYear ? `, ${stats.earliestYear} to today` : ""}.
        </p>
        <form action="/" method="get" role="search" className="flex gap-2">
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

        <div className="flex flex-wrap justify-center gap-2 pt-5">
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

      {/* The archive, browsable by year. */}
      {years.length > 1 && (
        <nav
          aria-label="Browse by year"
          className="mx-auto max-w-4xl border-y border-[var(--hairline)] py-3 text-center"
        >
          <span className="eyebrow eyebrow-bronze mr-3">From the archive</span>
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
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {result.rows.map((o) => (
              <NoticeCard key={o.id} o={o} />
            ))}
          </div>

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

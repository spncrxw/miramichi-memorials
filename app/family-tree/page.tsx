import type { Metadata } from "next";
import Link from "next/link";
import { VioletSprig } from "@/components/Flora";
import { PersonResult } from "@/components/family/PersonResult";
import { ProofLegend } from "@/components/family/ProofLegend";
import {
  countPeople,
  listPeopleBySurname,
  listSurnames,
  searchPeople,
  type PeoplePage,
} from "@/lib/family";
import { siteName } from "@/lib/site";

export const dynamic = "force-dynamic";

const description =
  "Find a person and their relatives in a family tree pieced together from Miramichi obituaries — parents, spouses, brothers and sisters, children and grandchildren.";

export const metadata: Metadata = {
  title: "Family tree",
  description,
  alternates: { canonical: "/family-tree" },
  openGraph: {
    title: `Family tree — ${siteName}`,
    description,
    url: "/family-tree",
  },
};

interface Search {
  q?: string;
  letter?: string;
  surname?: string;
  page?: string;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

function href(params: Search): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `/family-tree?${s}` : "/family-tree";
}

export default async function FamilyTreePage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const params = await searchParams;
  const q = params.q?.trim().slice(0, 100) || undefined;
  const surname = params.surname?.trim().slice(0, 80) || undefined;
  const letter = /^[A-Za-z]$/.test(params.letter ?? "")
    ? params.letter!.toUpperCase()
    : surname
      ? surname[0]?.toUpperCase()
      : undefined;
  const page = Math.max(1, Math.min(500, Number(params.page) || 1));

  const [total, results, surnames] = await Promise.all([
    countPeople().catch(() => 0),
    q
      ? searchPeople(q, page)
      : surname
        ? listPeopleBySurname(surname, page)
        : Promise.resolve(null),
    letter && !q ? listSurnames(letter) : Promise.resolve([]),
  ]);

  return (
    <div>
      <section className="mx-auto max-w-2xl pt-6 pb-8 text-center">
        <nav aria-label="Breadcrumb" className="pb-6 text-left">
          <Link href="/" className="eyebrow no-underline hover:underline">
            ← All notices
          </Link>
        </nav>
        <div className="flex justify-center pb-3">
          <span className="sway-2">
            <VioletSprig size={40} />
          </span>
        </div>
        <h2 className="display pb-3 text-3xl italic sm:text-[2.1rem]">Family tree</h2>
        <p className="pb-3 text-[1.02rem] leading-relaxed text-[var(--ink-soft)]">
          Obituaries name a great many people — parents, husbands and wives,
          brothers and sisters, children and grandchildren. This tree connects
          them, so you can follow a family from one notice to the next.
        </p>
        <p className="pb-3 text-[0.95rem] leading-relaxed text-[var(--ink-soft)]">
          It is built <strong className="font-medium text-[var(--ink)]">automatically</strong>{" "}
          by reading the obituary text, not by a genealogist, so it can contain
          mistakes: two people with the same name may be joined, or one person
          split in two. Every page links back to the notices it came from.
        </p>
        <p className="pb-6 text-[0.95rem] leading-relaxed text-[var(--ink-soft)]">
          Links are being checked against the obituaries and, for some
          families, against public records such as birth and marriage
          registrations, censuses and cemetery records. Each is marked{" "}
          <strong className="font-medium text-[var(--ink)]">proven</strong>,{" "}
          <strong className="font-medium text-[var(--ink)]">probable</strong>,{" "}
          <strong className="font-medium text-[var(--ink)]">possible</strong> or{" "}
          <strong className="font-medium text-[var(--ink)]">unproven</strong>, with
          its sources listed. Links the evidence shows to be wrong are taken
          out of the tree.{" "}
          <a href="#proof-legend-heading" className="underline">
            What the levels mean
          </a>
          .
        </p>

        <form action="/family-tree" method="get" role="search" className="flex gap-2">
          <label htmlFor="q" className="sr-only">
            Search the family tree by name
          </label>
          <input
            id="q"
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search by name, maiden name or nickname…"
            autoComplete="off"
            className="display w-full rounded-md border border-[var(--hairline)] bg-[var(--paper-raised)] px-5 py-3.5 text-xl placeholder:text-[var(--ink-soft)]/60"
          />
          <button
            type="submit"
            className="eyebrow shrink-0 cursor-pointer rounded-md border border-[var(--river)] bg-[var(--river)] px-6 !text-[var(--paper-raised)] transition-opacity hover:opacity-90"
          >
            Search
          </button>
        </form>
        {total > 0 && (
          <p className="eyebrow pt-3">
            {total.toLocaleString("en-CA")} people in the tree
          </p>
        )}
        <p className="pt-4">
          <Link
            href="/cemeteries"
            className="eyebrow eyebrow-bronze underline decoration-[var(--hairline)] underline-offset-4 hover:decoration-[var(--bronze)]"
          >
            Resting places: browse the cemeteries →
          </Link>
        </p>
      </section>

      <nav
        aria-label="Browse by surname"
        className="mx-auto max-w-4xl border-y border-[var(--hairline)] py-3.5 text-center"
      >
        <span className="eyebrow eyebrow-bronze">Browse by surname</span>
        <div className="mt-1.5 flex flex-wrap justify-center gap-x-0.5 gap-y-1">
          {LETTERS.map((l) => (
            <Link
              key={l}
              href={href({ letter: l })}
              aria-current={letter === l && !q ? "true" : undefined}
              className="year-link"
            >
              {l}
            </Link>
          ))}
        </div>
        {letter && !q && (
          <div className="mt-2 border-t border-[var(--hairline)]/60 pt-2">
            {surnames.length === 0 ? (
              <p className="py-1 text-[0.95rem] text-[var(--ink-soft)]">
                No surnames starting with {letter} yet.
              </p>
            ) : (
              <ul className="mt-1 flex flex-wrap justify-center gap-x-0.5 gap-y-1">
                {surnames.map((s) => (
                  <li key={s.surname}>
                    <Link
                      href={href({ surname: s.surname })}
                      aria-current={
                        surname?.toLowerCase() === s.surname.toLowerCase() ? "true" : undefined
                      }
                      className="year-link"
                    >
                      {s.surname}{" "}
                      <span className="opacity-60">
                        <span className="sr-only">(</span>
                        {s.n}
                        <span className="sr-only">{s.n === 1 ? " person)" : " people)"}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </nav>

      {total === 0 && !results ? (
        <div className="py-16 text-center">
          <p className="display text-2xl italic">The family tree is being built.</p>
          <p className="mx-auto max-w-xl pt-3 text-[var(--ink-soft)]">
            The obituaries are being read for the relatives they name. People
            will appear here as the work goes on.
          </p>
        </div>
      ) : results ? (
        <Results results={results} params={params} heading={q ? `“${q}”` : (surname ?? "")} />
      ) : null}
      <ProofLegend className="mx-auto max-w-2xl py-10" />
    </div>
  );
}

function Results({
  results,
  params,
  heading,
}: {
  results: PeoplePage;
  params: Search;
  heading: string;
}) {
  const lastPage = Math.max(1, Math.ceil(results.total / results.perPage));
  if (results.total === 0) {
    return (
      <div className="py-16 text-center">
        <p className="display text-2xl italic">No one in the tree matches {heading}.</p>
        <p className="pt-3 text-[var(--ink-soft)]">
          Try a shorter spelling, a maiden name, or the name the person went by.
        </p>
      </div>
    );
  }
  return (
    <section aria-labelledby="results-heading" className="pt-8">
      <h3 id="results-heading" className="eyebrow pb-4">
        {results.total.toLocaleString("en-CA")}{" "}
        {results.total === 1 ? "person" : "people"}
        {params.q ? " found" : ` named ${heading}`}
      </h3>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {results.rows.map((p) => (
          <PersonResult key={p.id} p={p} />
        ))}
      </ul>
      {lastPage > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-center gap-6 pt-10">
          {results.page > 1 ? (
            <Link
              className="eyebrow underline"
              href={href({ ...params, page: String(results.page - 1) })}
            >
              ← Previous
            </Link>
          ) : (
            <span className="eyebrow opacity-40">← Previous</span>
          )}
          <span className="eyebrow">
            Page {results.page} of {lastPage.toLocaleString("en-CA")}
          </span>
          {results.page < lastPage ? (
            <Link
              className="eyebrow underline"
              href={href({ ...params, page: String(results.page + 1) })}
            >
              Next →
            </Link>
          ) : (
            <span className="eyebrow opacity-40">Next →</span>
          )}
        </nav>
      )}
    </section>
  );
}

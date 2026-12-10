import Link from "next/link";
import type { EvidenceRow, LinkProof, Relative } from "@/lib/family";
import { ProofBadge } from "@/components/family/ProofBadge";
import { fmtDate } from "@/lib/format";

/**
 * "Sources" under one relative: a native <details> disclosure (works without
 * JavaScript) listing, for each stored link behind the relation, its
 * conclusion and every evidence row — supporting and contradicting.
 */

export interface SourceData {
  /** Evidence rows by rel_id (lib/family getRelationshipEvidence). */
  evidence: Map<string, EvidenceRow[]>;
  /** Titles of the obituaries a not-yet-reviewed link was read from. */
  obituaryTitles: Map<string, { id: string; name: string; passing_date: string | null }>;
  /** Display names of everyone on the page, for describing each link. */
  names: Map<string, string>;
}

const SOURCE_LABELS: Record<EvidenceRow["source_type"], string> = {
  obituary: "Obituary",
  vital_record: "Vital record",
  census: "Census",
  cemetery: "Cemetery record",
  newspaper: "Newspaper",
  church: "Church record",
  other: "Record",
};

const EVIDENCE_LABELS: Record<EvidenceRow["evidence"], string> = {
  direct: "direct evidence",
  indirect: "indirect evidence",
  negative: "negative evidence",
};

/** Only http(s) links are rendered as links. */
function safeUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function describe(link: LinkProof, names: Map<string, string>): string {
  const a = names.get(link.from) ?? "Someone not shown here";
  const b = names.get(link.to) ?? "someone not shown here";
  switch (link.type) {
    case "parent": {
      const role =
        link.qualifier === "step"
          ? "step-parent"
          : link.qualifier === "adoptive"
            ? "adoptive parent"
            : "parent";
      return `${a}, ${role} of ${b}`;
    }
    case "spouse": {
      const what =
        link.qualifier === "former"
          ? "former spouses"
          : link.qualifier === "partner"
            ? "partners"
            : "spouses";
      return `${a} and ${b}, ${what}`;
    }
    case "sibling": {
      const what =
        link.qualifier === "half"
          ? "half-siblings"
          : link.qualifier === "step"
            ? "step-siblings"
            : "siblings";
      return `${a} and ${b}, ${what}`;
    }
  }
}

function EvidenceItem({ row }: { row: EvidenceRow }) {
  const against = row.verdict === "contradicts";
  const url = safeUrl(row.url);
  const date = fmtDate(row.obituary_date);
  const meta = [
    SOURCE_LABELS[row.source_type] ?? "Record",
    row.source_class,
    row.information && row.information !== "undetermined" ? `${row.information} information` : null,
    EVIDENCE_LABELS[row.evidence],
  ].filter(Boolean);

  return (
    <li
      className={`border-l-2 py-1 pl-3 ${
        against ? "border-[var(--bronze)]" : "border-[var(--hairline)]"
      }`}
    >
      <p
        className={`eyebrow !text-[0.62rem] ${against ? "eyebrow-bronze" : ""}`}
      >
        {against ? "Contradicts this link" : "Supports this link"}
      </p>
      {row.source_type === "obituary" && row.obituary_id ? (
        <p>
          <Link href={`/obituary/${row.obituary_id}`} className="underline">
            Obituary of {row.obituary_name ?? "an unnamed person"}
          </Link>
          {date ? <span className="text-[var(--ink-soft)]">{` · ${date}`}</span> : null}
        </p>
      ) : (
        <p className="text-[var(--ink)]">{row.citation}</p>
      )}
      {row.quote && (
        <blockquote className="display my-1 italic text-[var(--ink)]">
          &ldquo;{row.quote}&rdquo;
        </blockquote>
      )}
      {row.source_type !== "obituary" && url && (
        <p className="break-all">
          <a href={url} className="underline" rel="noopener noreferrer">
            {url}
          </a>
        </p>
      )}
      <p className="text-[0.85rem] text-[var(--ink-soft)]">{meta.join(" · ")}</p>
    </li>
  );
}

function Unreviewed({ link, data }: { link: LinkProof; data: SourceData }) {
  const obits = link.obituaryIds
    .map((id) => data.obituaryTitles.get(id))
    .filter((o) => o !== undefined);
  if (obits.length === 0) {
    return <p className="text-[var(--ink-soft)]">No sources are recorded for this link yet.</p>;
  }
  return (
    <p className="text-[var(--ink-soft)]">
      Not yet checked against the evidence. Read from{" "}
      {obits.map((o, i) => (
        <span key={o.id}>
          {i > 0 && (i === obits.length - 1 ? " and " : ", ")}
          <Link href={`/obituary/${o.id}`} className="underline">
            the obituary of {o.name}
          </Link>
        </span>
      ))}
      .
    </p>
  );
}

export function RelationshipSources({ r, data }: { r: Relative; data: SourceData }) {
  const groups = r.links.map((link) => ({
    link,
    rows: link.relId ? (data.evidence.get(link.relId) ?? []) : [],
  }));
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  const against = groups.reduce(
    (n, g) => n + g.rows.filter((row) => row.verdict === "contradicts").length,
    0
  );
  const count =
    total > 0
      ? ` (${total} ${total === 1 ? "record" : "records"}${against ? `, ${against} contradicting` : ""})`
      : "";
  const several = groups.length > 1;

  return (
    <details className="group pt-1.5 text-[0.92rem] leading-snug">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-[var(--river)] underline decoration-[var(--hairline)] underline-offset-4 hover:decoration-[var(--river)] [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="inline-block text-[0.7rem] transition-transform group-open:rotate-90 motion-reduce:transition-none">
          ▸
        </span>
        Sources{count}
        <span className="sr-only">{` for ${r.person.display_name}`}</span>
      </summary>
      <div className="mt-2 space-y-3 border-l border-[var(--hairline)] pl-3">
        {several && (
          <p className="text-[var(--ink-soft)]">
            This relation is made of {groups.length} links; it is only as sure as the weakest.
          </p>
        )}
        {groups.map(({ link, rows }) => (
          <div key={link.key} className="space-y-1.5">
            {several && (
              <p className="flex flex-wrap items-baseline gap-x-2 text-[var(--ink)]">
                <span>{describe(link, data.names)}</span>
                <ProofBadge level={link.level} />
              </p>
            )}
            {link.argument && (
              <p>
                <span className="eyebrow eyebrow-bronze !text-[0.62rem]">Conclusion </span>
                {link.argument}
              </p>
            )}
            {rows.length > 0 ? (
              <ul className="space-y-2">
                {rows.map((row) => (
                  <EvidenceItem key={row.id} row={row} />
                ))}
              </ul>
            ) : (
              <Unreviewed link={link} data={data} />
            )}
          </div>
        ))}
      </div>
    </details>
  );
}

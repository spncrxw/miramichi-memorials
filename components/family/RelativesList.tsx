import Link from "next/link";
import type { FamilyView, Relation, Relative } from "@/lib/family";
import { GROUP_TITLES, lifeYears, relationLabel } from "@/components/family/format";

const ORDER: Relation[] = ["parent", "spouse", "sibling", "child", "grandparent", "grandchild"];

function groupOf(view: FamilyView, relation: Relation): Relative[] {
  switch (relation) {
    case "grandparent":
      return view.grandparents;
    case "parent":
      return view.parents;
    case "spouse":
      return view.spouses;
    case "sibling":
      return view.siblings;
    case "child":
      return view.children;
    case "grandchild":
      return view.grandchildren;
  }
}

/**
 * The family as plain lists by relation — how a screen reader (or a narrow
 * phone) best takes in the tree, and where each possible link explains
 * itself.
 */
export function RelativesList({
  view,
  obituaryTitles,
}: {
  view: FamilyView;
  obituaryTitles: Map<string, { id: string; name: string }>;
}) {
  const names = new Map(
    [
      ...view.parents,
      ...view.children,
    ].map((r) => [r.person.id, r.person.display_name])
  );
  const groups = ORDER.map((relation) => ({ relation, people: groupOf(view, relation) })).filter(
    (g) => g.people.length > 0
  );
  if (groups.length === 0) return null;

  return (
    <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
      {groups.map(({ relation, people }) => (
        <section key={relation} aria-labelledby={`rel-${relation}`}>
          <h3 id={`rel-${relation}`} className="eyebrow eyebrow-bronze border-b border-[var(--hairline)] pb-2">
            {GROUP_TITLES[relation]}
            <span className="sr-only"> ({people.length})</span>
          </h3>
          <ul className="divide-y divide-[var(--hairline)]/70">
            {people.map((r) => (
              <RelativeItem
                key={r.person.id}
                r={r}
                viaName={r.via ? names.get(r.via) : undefined}
                obituaryTitles={obituaryTitles}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function RelativeItem({
  r,
  viaName,
  obituaryTitles,
}: {
  r: Relative;
  viaName?: string;
  obituaryTitles: Map<string, { id: string; name: string }>;
}) {
  const years = lifeYears(r.person);
  const sources = r.evidence.map((id) => obituaryTitles.get(id)).filter((o) => o !== undefined);
  const notes: string[] = [];
  if (viaName) notes.push(r.relation === "grandparent" ? `parent of ${viaName}` : `child of ${viaName}`);
  if (r.inferred && !r.possible) notes.push("through a shared parent");
  if (r.person.residence) notes.push(`of ${r.person.residence}`);

  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="eyebrow !text-[0.66rem]">{relationLabel(r)}</span>
        {r.possible && (
          <span className="eyebrow rounded-full border border-dashed border-[var(--violet)] px-1.5 !text-[0.6rem] !tracking-[0.08em] !text-[var(--violet)]">
            possible match
          </span>
        )}
      </div>
      <Link
        href={`/person/${r.person.id}`}
        className="display text-lg leading-snug text-[var(--ink)] underline decoration-[var(--hairline)] hover:decoration-[var(--river)]"
      >
        {r.person.display_name}
      </Link>
      {years && <span className="display pl-2 italic text-[var(--ink-soft)]">{years}</span>}
      {notes.length > 0 && (
        <p className="text-[0.92rem] leading-snug text-[var(--ink-soft)]">{notes.join(" · ")}</p>
      )}
      {r.possible && (
        <p className="pt-1 text-[0.92rem] leading-snug text-[var(--ink-soft)]">
          {r.inferred
            ? "Suggested because they may share a parent, but the notices don't confirm it."
            : "The notices suggest this link but don't confirm it — it may be a different person with the same name."}
          {sources.length > 0 && (
            <>
              {" "}
              Based on{" "}
              {sources.map((o, i) => (
                <span key={o.id}>
                  {i > 0 && (i === sources.length - 1 ? " and " : ", ")}
                  <Link href={`/obituary/${o.id}`} className="underline">
                    the obituary of {o.name}
                  </Link>
                </span>
              ))}
              .
            </>
          )}
        </p>
      )}
    </li>
  );
}

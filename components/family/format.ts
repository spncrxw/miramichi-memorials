import type { PersonRow, Relation, Relative, ShownLevel } from "@/lib/family";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "1925", "1925-06" or "1925-06-14" → "1925", "June 1925", "June 14, 1925". */
export function fmtPartialDate(d: string | null | undefined): string | null {
  if (!d) return null;
  const m = d.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
  if (!m) return null;
  const [, y, mo, day] = m;
  const month = mo ? MONTHS[Number(mo) - 1] : undefined;
  if (!month) return y;
  if (!day) return `${month} ${y}`;
  return `${month} ${Number(day)}, ${y}`;
}

/**
 * Short life line for tree nodes and lists: "1925 – 2008", "b. 1950",
 * "d. 1971", "Deceased", or null. Unknown status shows nothing — never
 * "living".
 */
export function lifeYears(
  p: Pick<PersonRow, "birth_date" | "death_date" | "is_deceased">
): string | null {
  const by = p.birth_date?.slice(0, 4);
  const dy = p.death_date?.slice(0, 4);
  if (by && dy) return `${by} – ${dy}`;
  if (dy) return `d. ${dy}`;
  if (by) return p.is_deceased === 1 ? `${by} – ?` : `b. ${by}`;
  if (p.is_deceased === 1) return "Deceased";
  return null;
}

type Sex = "M" | "F" | null;

const WORDS: Record<Relation, [male: string, female: string, any: string]> = {
  grandparent: ["Grandfather", "Grandmother", "Grandparent"],
  parent: ["Father", "Mother", "Parent"],
  spouse: ["Husband", "Wife", "Spouse"],
  sibling: ["Brother", "Sister", "Sibling"],
  child: ["Son", "Daughter", "Child"],
  grandchild: ["Grandson", "Granddaughter", "Grandchild"],
};

function word(relation: Relation, sex: Sex): string {
  const [m, f, any] = WORDS[relation];
  return sex === "M" ? m : sex === "F" ? f : any;
}

/** "Stepfather", "Half-sister", "Former wife", "Partner", "Granddaughter"… */
export function relationLabel(r: Pick<Relative, "relation" | "qualifier" | "person">): string {
  const sex = (r.person.sex === "M" || r.person.sex === "F" ? r.person.sex : null) as Sex;
  const base = word(r.relation, sex);
  switch (r.qualifier) {
    case "step":
      return r.relation.startsWith("grand")
        ? `Step-${base.toLowerCase()}`
        : `Step${base.toLowerCase()}`;
    case "half":
      return `Half-${base.toLowerCase()}`;
    case "adoptive":
      return r.relation === "child" ? `Adopted ${base.toLowerCase()}` : `Adoptive ${base.toLowerCase()}`;
    case "former":
      return `Former ${base.toLowerCase()}`;
    case "partner":
      return "Partner";
    default:
      return base;
  }
}

export const GROUP_TITLES: Record<Relation, string> = {
  grandparent: "Grandparents",
  parent: "Parents",
  spouse: "Spouses & partners",
  sibling: "Brothers & sisters",
  child: "Children",
  grandchild: "Grandchildren",
};

/** The person's first name, for friendly copy ("Donald's obituary"). */
export function firstName(p: Pick<PersonRow, "given_names" | "display_name">): string {
  return (p.given_names ?? p.display_name).split(/\s+/)[0] ?? p.display_name;
}

export const LEVEL_LABELS: Record<ShownLevel, string> = {
  proven: "Proven",
  probable: "Probable",
  possible: "Possible",
  unproven: "Unproven",
};

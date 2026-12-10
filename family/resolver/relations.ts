// Relation algebra over the extraction schema's relation vocabulary.

export type Relation =
  | "self"
  | "spouse"
  | "partner"
  | "former_spouse"
  | "parent"
  | "child"
  | "sibling"
  | "grandparent"
  | "grandchild"
  | "great_grandparent"
  | "grandchild_in_law"
  | "great_grandchild"
  | "great_great_grandchild"
  | "parent_in_law"
  | "child_in_law"
  | "sibling_in_law"
  | "aunt_uncle"
  | "niece_nephew"
  | "great_aunt_uncle"
  | "grand_niece_nephew"
  | "cousin"
  | "godparent"
  | "godchild"
  | "other";

export const INVERSE: Record<Relation, Relation> = {
  self: "self",
  spouse: "spouse",
  partner: "partner",
  former_spouse: "former_spouse",
  parent: "child",
  child: "parent",
  sibling: "sibling",
  grandparent: "grandchild",
  grandchild: "grandparent",
  great_grandparent: "great_grandchild",
  great_grandchild: "great_grandparent",
  great_great_grandchild: "other",
  grandchild_in_law: "other",
  parent_in_law: "child_in_law",
  child_in_law: "parent_in_law",
  sibling_in_law: "sibling_in_law",
  aunt_uncle: "niece_nephew",
  niece_nephew: "aunt_uncle",
  great_aunt_uncle: "grand_niece_nephew",
  grand_niece_nephew: "great_aunt_uncle",
  cousin: "cousin",
  godparent: "godchild",
  godchild: "godparent",
  other: "other",
};

/** Spouse-like relations are interchangeable when comparing across obituaries. */
export function base(r: Relation): Relation {
  return r === "partner" || r === "former_spouse" ? "spouse" : r;
}

// COMPOSE[a][b] = what "b of (a of X)" can be to X. "self" means X itself.
const C: Partial<Record<Relation, Partial<Record<Relation, Relation[]>>>> = {
  self: {},
  sibling: {
    sibling: ["sibling", "self"],
    parent: ["parent"],
    child: ["niece_nephew"],
    spouse: ["sibling_in_law"],
    grandparent: ["grandparent"],
    niece_nephew: ["niece_nephew", "child"],
    aunt_uncle: ["aunt_uncle"],
    sibling_in_law: ["sibling_in_law", "spouse"],
    grandchild: ["grand_niece_nephew"],
    cousin: ["cousin"],
    great_aunt_uncle: ["great_aunt_uncle"],
    great_grandparent: ["great_grandparent"],
  },
  spouse: {
    spouse: ["self"],
    child: ["child"],
    grandchild: ["grandchild"],
    great_grandchild: ["great_grandchild"],
    sibling: ["sibling_in_law"],
    parent: ["parent_in_law"],
    child_in_law: ["child_in_law"],
    sibling_in_law: ["sibling_in_law", "sibling"],
    niece_nephew: ["niece_nephew"],
    grandchild_in_law: ["grandchild_in_law"],
    parent_in_law: ["parent"],
    grand_niece_nephew: ["grand_niece_nephew"],
  },
  parent: {
    spouse: ["parent"],
    child: ["sibling", "self"],
    sibling: ["aunt_uncle"],
    parent: ["grandparent"],
    grandparent: ["great_grandparent"],
    grandchild: ["child", "niece_nephew"],
    niece_nephew: ["cousin"],
    sibling_in_law: ["aunt_uncle"],
    child_in_law: ["spouse", "sibling_in_law"],
    aunt_uncle: ["great_aunt_uncle"],
    great_grandchild: ["grandchild", "grand_niece_nephew"],
  },
  child: {
    spouse: ["child_in_law"],
    child: ["grandchild"],
    grandchild: ["great_grandchild"],
    great_grandchild: ["great_great_grandchild"],
    sibling: ["child"],
    parent: ["self", "spouse", "former_spouse", "partner"],
    sibling_in_law: ["child_in_law", "child"],
    child_in_law: ["grandchild_in_law"],
    grandparent: ["parent", "parent_in_law"],
    aunt_uncle: ["sibling", "sibling_in_law"],
    niece_nephew: ["grandchild"],
    cousin: ["niece_nephew"],
  },
  grandparent: {
    child: ["parent", "aunt_uncle"],
    grandchild: ["sibling", "cousin", "self"],
    spouse: ["grandparent"],
    sibling: ["great_aunt_uncle"],
    parent: ["great_grandparent"],
  },
  grandchild: {
    parent: ["child", "child_in_law"],
    grandparent: ["self", "spouse"],
    sibling: ["grandchild"],
    spouse: ["grandchild_in_law"],
    child: ["great_grandchild"],
  },
  child_in_law: {
    spouse: ["child"],
    child: ["grandchild"],
    parent_in_law: ["self", "spouse"],
  },
  parent_in_law: {
    child: ["spouse", "sibling_in_law"],
    child_in_law: ["self"],
    spouse: ["parent_in_law"],
  },
  sibling_in_law: {
    spouse: ["sibling", "sibling_in_law"],
    child: ["niece_nephew"],
    sibling_in_law: ["sibling", "sibling_in_law", "self"],
  },
  aunt_uncle: {
    child: ["cousin"],
    sibling: ["parent", "aunt_uncle"],
    niece_nephew: ["self", "sibling", "cousin"],
    spouse: ["aunt_uncle"],
  },
  niece_nephew: {
    parent: ["sibling", "sibling_in_law"],
    aunt_uncle: ["self", "sibling", "spouse", "sibling_in_law"],
    sibling: ["niece_nephew"],
    child: ["grand_niece_nephew"],
  },
  cousin: {
    cousin: ["cousin", "sibling", "self"],
    parent: ["aunt_uncle"],
    sibling: ["cousin"],
  },
};

/** Possible relations of "b of (a of X)" to X. */
export function compose(a: Relation, b: Relation): Relation[] {
  if (a === "self") return [b];
  if (b === "self") return [a];
  return C[base(a)]?.[base(b)] ?? [];
}

/** Do relations r1 (of person X) and expected set agree, treating spouse kinds alike? */
export function relIn(r: Relation, set: Relation[]): boolean {
  const b = base(r);
  return set.some((s) => base(s) === b);
}

/** Generation offset relative to the subject (parent = -1, child = +1). */
export const GENERATION: Partial<Record<Relation, number>> = {
  self: 0,
  spouse: 0,
  partner: 0,
  former_spouse: 0,
  sibling: 0,
  sibling_in_law: 0,
  cousin: 0,
  parent: -1,
  parent_in_law: -1,
  aunt_uncle: -1,
  grandparent: -2,
  great_aunt_uncle: -2,
  great_grandparent: -3,
  child: 1,
  child_in_law: 1,
  niece_nephew: 1,
  grandchild: 2,
  grandchild_in_law: 2,
  grand_niece_nephew: 2,
  great_grandchild: 3,
  great_great_grandchild: 4,
};

export type EdgeType = "parent" | "spouse" | "sibling";

/**
 * Edge between a relative M and its via-person V (both relatives of the same
 * subject), by (relation of V, relation of M). "MV" = M is parent of V,
 * "VM" = V is parent of M. `descent`: a blood line the extraction may have
 * grouped by surname alone (graph.ts checks the text for a tie); the others
 * are in-law conventions the notice states.
 */
export const VIA_EDGES: Record<string, { type: EdgeType; dir: "MV" | "VM" | "sym"; conf: number; descent?: true }> = {
  "child>grandchild": { type: "parent", dir: "VM", conf: 0.9, descent: true },
  "child_in_law>grandchild": { type: "parent", dir: "VM", conf: 0.85, descent: true },
  "grandchild>great_grandchild": { type: "parent", dir: "VM", conf: 0.9, descent: true },
  "great_grandchild>great_great_grandchild": { type: "parent", dir: "VM", conf: 0.9, descent: true },
  "grandchild>grandchild_in_law": { type: "spouse", dir: "sym", conf: 0.85 },
  "sibling>niece_nephew": { type: "parent", dir: "VM", conf: 0.9, descent: true },
  "sibling_in_law>niece_nephew": { type: "parent", dir: "VM", conf: 0.85, descent: true },
  "niece_nephew>grand_niece_nephew": { type: "parent", dir: "VM", conf: 0.9, descent: true },
  "parent>grandparent": { type: "parent", dir: "MV", conf: 0.9, descent: true },
  "grandparent>great_grandparent": { type: "parent", dir: "MV", conf: 0.9, descent: true },
  "parent>aunt_uncle": { type: "sibling", dir: "sym", conf: 0.85, descent: true },
  "aunt_uncle>cousin": { type: "parent", dir: "VM", conf: 0.85, descent: true },
  "spouse>parent_in_law": { type: "parent", dir: "MV", conf: 0.9 },
  "spouse>sibling_in_law": { type: "sibling", dir: "sym", conf: 0.85 },
  "child>child_in_law": { type: "spouse", dir: "sym", conf: 0.9 },
  "sibling>sibling_in_law": { type: "spouse", dir: "sym", conf: 0.9 },
};

import type { D1Database } from "@cloudflare/workers-types";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { memoTtl } from "@/lib/cache";

/**
 * Family-tree reads (migrations/0003_family_tree.sql). The tree is built by
 * the extraction pipeline from obituary text; these queries only read it.
 *
 * A family view is a handful of indexed lookups around one person — their
 * own edges, then one more hop out from their parents, children, spouses and
 * siblings — never a walk over the whole graph.
 */

type SqlValue = string | number | null;

async function getDb(): Promise<D1Database> {
  const { env } = await getCloudflareContext({ async: true });
  return env.DB;
}

async function all<T>(sql: string, args: SqlValue[] = []): Promise<T[]> {
  const db = await getDb();
  const res = await db.prepare(sql).bind(...args).all<T>();
  return res.results;
}

async function one<T>(sql: string, args: SqlValue[] = []): Promise<T | null> {
  const rows = await all<T>(sql, args);
  return rows[0] ?? null;
}

/** D1 caps bound parameters per statement at 100. */
const MAX_PARAMS = 90;

function chunks<T>(items: T[], size = MAX_PARAMS): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function placeholders(n: number): string {
  return Array.from({ length: n }, () => "?").join(",");
}

// ---------------------------------------------------------------------------
// rows

export interface PersonRow {
  id: string;
  display_name: string;
  given_names: string | null;
  surname: string | null;
  maiden_name: string | null;
  nicknames: string | null; // JSON array of strings
  sex: string | null;
  birth_date: string | null;
  birth_place: string | null;
  death_date: string | null;
  death_place: string | null;
  residence: string | null;
  is_deceased: number | null;
  obituary_id: string | null;
  updated_at: string;
}

export type RelType = "parent" | "spouse" | "sibling";
export type Qualifier = "step" | "half" | "adoptive" | "former" | "partner";

/**
 * Genealogical Proof Standard levels (migrations/0005_relationship_evidence.sql,
 * family/RESEARCH-PLAN.md). Disproven links are kept in the database for the
 * record but never read into a family view.
 */
export type ProofLevel = "proven" | "probable" | "possible" | "unproven" | "disproven";
export type ShownLevel = Exclude<ProofLevel, "disproven">;

export interface RelationshipRow {
  person_a: string;
  person_b: string;
  type: RelType;
  qualifier: Qualifier | null;
  confidence: number;
  status: "confirmed" | "possible";
  evidence: string; // JSON array of obituary ids
  rel_id: string | null;
  proof_level: ProofLevel | null;
  proof_argument: string | null;
}

/** Strongest first. */
export const SHOWN_LEVELS: ShownLevel[] = ["proven", "probable", "possible", "unproven"];

const LEVEL_RANK: Record<ShownLevel, number> = { proven: 0, probable: 1, possible: 2, unproven: 3 };

/**
 * A link's proof level. Until the evidence pipeline has assessed a link,
 * the resolver's status stands in: a confirmed match is "probable" (one
 * notice says so), a possible match stays "possible".
 */
export function levelOf(e: Pick<RelationshipRow, "proof_level" | "status">): ShownLevel {
  const l = e.proof_level;
  if (l === "proven" || l === "probable" || l === "possible" || l === "unproven") return l;
  return e.status === "confirmed" ? "probable" : "possible";
}

/** A relation is only as sure as the weakest link on its path. */
function weakest(...levels: ShownLevel[]): ShownLevel {
  return levels.reduce((a, b) => (LEVEL_RANK[b] > LEVEL_RANK[a] ? b : a), "proven");
}

function strongest(levels: ShownLevel[]): ShownLevel {
  return levels.reduce((a, b) => (LEVEL_RANK[b] < LEVEL_RANK[a] ? b : a), "unproven");
}

/** Possible and unproven links are leads, drawn dashed — never shown as fact. */
export function isTentative(level: ShownLevel): boolean {
  return level === "possible" || level === "unproven";
}

export function parseNicknames(p: Pick<PersonRow, "nicknames">): string[] {
  if (!p.nicknames) return [];
  try {
    const v: unknown = JSON.parse(p.nicknames);
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

function parseEvidence(e: string): string[] {
  try {
    const v: unknown = JSON.parse(e);
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// search and browse

/** Escape a user query for FTS5 MATCH: quote each term, prefix-match the last. */
function toFtsQuery(q: string): string {
  const terms = q
    .split(/\s+/)
    .map((t) => t.replace(/["'*()]/g, "").trim())
    .filter(Boolean);
  if (terms.length === 0) return "";
  return terms
    .map((t, i) => (i === terms.length - 1 ? `"${t}"*` : `"${t}"`))
    .join(" ");
}

export interface PeoplePage {
  rows: PersonRow[];
  total: number;
  page: number;
  perPage: number;
}

export async function searchPeople(
  q: string,
  page = 1,
  perPage = 40
): Promise<PeoplePage> {
  const fts = toFtsQuery(q);
  page = Math.max(1, page);
  if (!fts) return { rows: [], total: 0, page, perPage };
  const [count, rows] = await Promise.all([
    one<{ n: number }>(
      "SELECT COUNT(*) AS n FROM people_fts WHERE people_fts MATCH ?",
      [fts]
    ),
    all<PersonRow>(
      `SELECT p.* FROM people_fts f JOIN people p ON p.rowid = f.rowid
       WHERE people_fts MATCH ?
       ORDER BY f.rank, p.display_name
       LIMIT ? OFFSET ?`,
      [fts, perPage, (page - 1) * perPage]
    ),
  ]);
  return { rows, total: Number(count?.n ?? 0), page, perPage };
}

/** People known by a surname, or born with it (maiden name). */
export async function listPeopleBySurname(
  surname: string,
  page = 1,
  perPage = 60
): Promise<PeoplePage> {
  page = Math.max(1, page);
  const where = "surname = ? COLLATE NOCASE OR maiden_name = ? COLLATE NOCASE";
  const [count, rows] = await Promise.all([
    one<{ n: number }>(`SELECT COUNT(*) AS n FROM people WHERE ${where}`, [
      surname,
      surname,
    ]),
    all<PersonRow>(
      `SELECT * FROM people WHERE ${where}
       ORDER BY given_names COLLATE NOCASE, birth_date, display_name
       LIMIT ? OFFSET ?`,
      [surname, surname, perPage, (page - 1) * perPage]
    ),
  ]);
  return { rows, total: Number(count?.n ?? 0), page, perPage };
}

/** Surnames starting with one letter (an index range scan), with counts. */
export async function listSurnames(
  letter: string
): Promise<{ surname: string; n: number }[]> {
  const lo = letter.toLowerCase();
  if (!/^[a-z]$/.test(lo)) return [];
  const hi = String.fromCharCode(lo.charCodeAt(0) + 1);
  const rows = await all<{ surname: string; n: number }>(
    `SELECT MIN(surname) AS surname, COUNT(*) AS n FROM people
     WHERE surname >= ? COLLATE NOCASE AND surname < ? COLLATE NOCASE
     GROUP BY surname COLLATE NOCASE
     ORDER BY surname COLLATE NOCASE
     LIMIT 1000`,
    [lo, hi]
  );
  return rows.map((r) => ({ surname: r.surname, n: Number(r.n) }));
}

async function countPeopleUncached(): Promise<number> {
  const row = await one<{ n: number }>("SELECT COUNT(*) AS n FROM people");
  return Number(row?.n ?? 0);
}

/** Cached: the tree grows when the pipeline runs, not per request. */
export const countPeople = memoTtl(countPeopleUncached, 10 * 60 * 1000);

// ---------------------------------------------------------------------------
// one person

export async function getPerson(id: string): Promise<PersonRow | null> {
  return one<PersonRow>("SELECT * FROM people WHERE id = ?", [id]);
}

/** The person whose own obituary this is, if the tree has them. */
export async function getPersonIdForObituary(obituaryId: string): Promise<string | null> {
  const row = await one<{ id: string }>(
    "SELECT id FROM people WHERE obituary_id = ? LIMIT 1",
    [obituaryId]
  );
  return row?.id ?? null;
}

export interface PersonObituary {
  obituary_id: string;
  role: "subject" | "mentioned";
  relation: string | null;
  name: string;
  funeral_home: string;
  passing_date: string | null;
  source_created_at: string | null;
}

/** Every obituary that names this person, newest first. */
export async function listPersonObituaries(personId: string): Promise<PersonObituary[]> {
  return all<PersonObituary>(
    `SELECT po.obituary_id, po.role, po.relation, o.name, o.funeral_home,
            o.passing_date, o.source_created_at
     FROM person_obituaries po JOIN obituaries o ON o.id = po.obituary_id
     WHERE po.person_id = ?
     ORDER BY po.role = 'subject' DESC,
              COALESCE(o.passing_date, substr(o.source_created_at, 1, 10)) DESC
     LIMIT 200`,
    [personId]
  );
}

export interface OwnObituary {
  id: string;
  name: string;
  funeral_home: string;
  passing_date: string | null;
  image_url: string | null;
  image_id: string | null;
  image_status: string | null;
}

export async function getOwnObituary(obituaryId: string): Promise<OwnObituary | null> {
  return one<OwnObituary>(
    `SELECT id, name, funeral_home, passing_date, image_url, image_id, image_status
     FROM obituaries WHERE id = ?`,
    [obituaryId]
  );
}

export async function getObituaryTitles(
  ids: string[]
): Promise<Map<string, { id: string; name: string; passing_date: string | null }>> {
  const found = new Map<string, { id: string; name: string; passing_date: string | null }>();
  for (const chunk of chunks([...new Set(ids)])) {
    const rows = await all<{ id: string; name: string; passing_date: string | null }>(
      `SELECT id, name, passing_date FROM obituaries WHERE id IN (${placeholders(chunk.length)})`,
      chunk
    );
    for (const r of rows) found.set(r.id, r);
  }
  return found;
}

async function getPeople(ids: string[]): Promise<Map<string, PersonRow>> {
  const found = new Map<string, PersonRow>();
  const lists = await Promise.all(
    chunks([...new Set(ids)]).map((chunk) =>
      all<PersonRow>(
        `SELECT * FROM people WHERE id IN (${placeholders(chunk.length)})`,
        chunk
      )
    )
  );
  for (const rows of lists) for (const r of rows) found.set(r.id, r);
  return found;
}

/** Edges with any of `ids` on either end (each side uses its own index). */
async function edgesTouching(ids: string[], types?: RelType[]): Promise<RelationshipRow[]> {
  if (ids.length === 0) return [];
  const typeFilter = types ? ` AND type IN (${placeholders(types.length)})` : "";
  const idChunks = chunks([...new Set(ids)], MAX_PARAMS - (types?.length ?? 0));
  const queries = idChunks.flatMap((chunk) =>
    (["person_a", "person_b"] as const).map((col) =>
      all<RelationshipRow>(
        `SELECT * FROM relationships
         WHERE ${col} IN (${placeholders(chunk.length)})${typeFilter}
           AND (proof_level IS NULL OR proof_level <> 'disproven')
         LIMIT 2000`,
        [...chunk, ...(types ?? [])]
      )
    )
  );
  const seen = new Set<string>();
  const out: RelationshipRow[] = [];
  for (const rows of await Promise.all(queries)) {
    for (const r of rows) {
      const key = `${r.person_a}|${r.person_b}|${r.type}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(r);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// family view

export type Relation =
  | "grandparent"
  | "parent"
  | "spouse"
  | "sibling"
  | "child"
  | "grandchild";

/** One stored relationship behind a relative, with what proves it. */
export interface LinkProof {
  /** person_a|person_b|type — unique even before rel_id is filled in. */
  key: string;
  relId: string | null;
  from: string;
  to: string;
  type: RelType;
  qualifier: Qualifier | null;
  level: ShownLevel;
  argument: string | null;
  /** Obituary ids the resolver read the link from (the older evidence column). */
  obituaryIds: string[];
}

export interface Relative {
  person: PersonRow;
  relation: Relation;
  /** step / half / adoptive / former / partner, from the edges on the path. */
  qualifier: Qualifier | null;
  /** The weakest proof level on the path (the best path, for inferred siblings). */
  level: ShownLevel;
  /** True when the level is possible or unproven: drawn dashed, never stated as fact. */
  possible: boolean;
  /** True for siblings inferred from a shared parent rather than stated. */
  inferred: boolean;
  /** The relative in between: the parent of a grandparent link, the child of a grandchild link. */
  via: string | null;
  /** The stored links that make up the relation (two for grandparents, more for inferred siblings). */
  links: LinkProof[];
}

/** An edge between two people who are both shown in the family view. */
export interface FamilyLink {
  from: string;
  to: string;
  type: RelType;
  qualifier: Qualifier | null;
  level: ShownLevel;
  possible: boolean;
}

export interface FamilyView {
  person: PersonRow;
  grandparents: Relative[];
  parents: Relative[];
  spouses: Relative[];
  siblings: Relative[];
  children: Relative[];
  grandchildren: Relative[];
  links: FamilyLink[];
}

interface Step {
  id: string;
  qualifier: Qualifier | null;
  level: ShownLevel;
  links: LinkProof[];
}

function proofOf(edge: RelationshipRow): LinkProof {
  return {
    key: `${edge.person_a}|${edge.person_b}|${edge.type}`,
    relId: edge.rel_id ?? null,
    from: edge.person_a,
    to: edge.person_b,
    type: edge.type,
    qualifier: edge.qualifier,
    level: levelOf(edge),
    argument: edge.proof_argument ?? null,
    obituaryIds: parseEvidence(edge.evidence),
  };
}

function stepOf(edge: RelationshipRow, other: string): Step {
  const proof = proofOf(edge);
  return { id: other, qualifier: edge.qualifier, level: proof.level, links: [proof] };
}

function uniqueLinks(links: LinkProof[]): LinkProof[] {
  const seen = new Set<string>();
  return links.filter((l) => !seen.has(l.key) && !!seen.add(l.key));
}

/** Combine two links into one two-step relation (grandparent, grandchild). */
function chain(a: Step, b: Step): Omit<Step, "id"> {
  // A step- or adoptive link anywhere makes the whole relation step/adoptive.
  const q =
    a.qualifier === "step" || b.qualifier === "step"
      ? "step"
      : a.qualifier === "adoptive" || b.qualifier === "adoptive"
        ? "adoptive"
        : null;
  return {
    qualifier: q,
    level: weakest(a.level, b.level),
    links: uniqueLinks([...a.links, ...b.links]),
  };
}

/** Better = stronger proof, then unqualified. */
function rank(r: { level: ShownLevel; qualifier: Qualifier | null }): number {
  return LEVEL_RANK[r.level] * 2 + (r.qualifier ? 1 : 0);
}

const SPOUSE_ORDER: Record<string, number> = { "": 0, partner: 1, former: 2 };

function byBirth(a: PersonRow, b: PersonRow): number {
  const ad = a.birth_date ?? "9999";
  const bd = b.birth_date ?? "9999";
  return ad === bd ? a.display_name.localeCompare(b.display_name) : ad < bd ? -1 : 1;
}

export async function getFamilyView(id: string): Promise<FamilyView | null> {
  const person = await getPerson(id);
  if (!person) return null;

  // Ring 1: everyone linked to the person directly.
  const own = await edgesTouching([id]);
  const parents = new Map<string, Step>();
  const children = new Map<string, Step>();
  const spouses = new Map<string, Step>();
  const statedSiblings = new Map<string, Step>();
  for (const e of own) {
    const other = e.person_a === id ? e.person_b : e.person_a;
    if (other === id) continue;
    const step = stepOf(e, other);
    if (e.type === "parent") {
      (e.person_b === id ? parents : children).set(other, step);
    } else if (e.type === "spouse") {
      spouses.set(other, step);
    } else if (e.type === "sibling") {
      statedSiblings.set(other, step);
    }
  }

  // Ring 2: parent edges around the parents (grandparents, siblings by a
  // shared parent) and children (grandchildren), plus spouse edges among
  // ring 1 for the couples in the diagram.
  const ring1 = [...parents.keys(), ...children.keys(), ...spouses.keys(), ...statedSiblings.keys()];
  const around = await edgesTouching(ring1);

  const grandparents = new Map<string, Step & { via: string }>();
  const grandchildren = new Map<string, Step & { via: string }>();
  const siblingsByParent = new Map<string, { via: Step; edge: Step }[]>();

  for (const e of around) {
    if (e.type !== "parent") continue;
    // grandparent: parent of a parent
    const viaParent = parents.get(e.person_b);
    if (viaParent && e.person_a !== id) {
      const step = stepOf(e, e.person_a);
      const c = { ...chain(step, viaParent), id: e.person_a, via: e.person_b };
      const prev = grandparents.get(e.person_a);
      if (!prev || rank(c) < rank(prev)) grandparents.set(e.person_a, c);
    }
    // sibling: another child of a parent
    const sharedParent = parents.get(e.person_a);
    if (sharedParent && e.person_b !== id) {
      const list = siblingsByParent.get(e.person_b) ?? [];
      list.push({ via: sharedParent, edge: stepOf(e, e.person_b) });
      siblingsByParent.set(e.person_b, list);
    }
    // grandchild: child of a child
    const viaChild = children.get(e.person_a);
    if (viaChild && e.person_b !== id) {
      const step = stepOf(e, e.person_b);
      const c = { ...chain(viaChild, step), id: e.person_b, via: e.person_a };
      const prev = grandchildren.get(e.person_b);
      if (!prev || rank(c) < rank(prev)) grandchildren.set(e.person_b, c);
    }
  }

  // Inferred siblings need their own parents to tell full from half.
  const inferredIds = [...siblingsByParent.keys()].filter((s) => !statedSiblings.has(s));
  const [siblingParentEdges, gpSpouseEdges] = await Promise.all([
    inferredIds.length
      ? edgesTouching(inferredIds, ["parent"])
      : Promise.resolve([] as RelationshipRow[]),
    edgesTouching([...grandparents.keys()], ["spouse"]),
  ]);
  const parentsOf = new Map<string, Set<string>>();
  for (const e of siblingParentEdges) {
    if (e.type !== "parent") continue;
    const set = parentsOf.get(e.person_b) ?? new Set<string>();
    set.add(e.person_a);
    parentsOf.set(e.person_b, set);
  }

  const siblings = new Map<string, Step & { inferred: boolean }>();
  for (const [sid, step] of statedSiblings) siblings.set(sid, { ...step, inferred: false });
  for (const [sid, paths] of siblingsByParent) {
    if (siblings.has(sid)) continue;
    const anyStep = paths.some(
      (p) => p.via.qualifier === "step" || p.edge.qualifier === "step"
    );
    const level = strongest(paths.map((p) => weakest(p.via.level, p.edge.level)));
    const theirs = parentsOf.get(sid) ?? new Set<string>();
    const shared = new Set(paths.map((p) => p.via.id));
    // Half: each has a known parent the other doesn't.
    const half =
      [...theirs].some((p) => !parents.has(p)) && [...parents.keys()].some((p) => !shared.has(p));
    siblings.set(sid, {
      id: sid,
      qualifier: anyStep ? "step" : half ? "half" : null,
      level,
      links: uniqueLinks(paths.flatMap((p) => [...p.via.links, ...p.edge.links])),
      inferred: true,
    });
  }

  // Each person appears once, in their closest relation.
  const placed = new Set<string>([id]);
  const claim = <T extends Step>(m: Map<string, T>) => {
    for (const k of [...m.keys()]) {
      if (placed.has(k)) m.delete(k);
      else placed.add(k);
    }
  };
  claim(parents);
  claim(spouses);
  claim(children);
  claim(siblings);
  claim(grandparents);
  claim(grandchildren);

  const people = await getPeople([...placed]);
  const rel = (
    relation: Relation,
    s: Step & { via?: string; inferred?: boolean }
  ): Relative | null => {
    const p = people.get(s.id);
    if (!p) return null;
    return {
      person: p,
      relation,
      qualifier: s.qualifier,
      level: s.level,
      possible: isTentative(s.level),
      inferred: s.inferred ?? false,
      via: s.via ?? null,
      links: s.links,
    };
  };
  const build = (relation: Relation, m: Map<string, Step & { via?: string; inferred?: boolean }>) =>
    [...m.values()].map((s) => rel(relation, s)).filter((r): r is Relative => r !== null);

  // Birth parents first (father, mother), then step-parents and possibles.
  const parentList = build("parent", parents).sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.person.sex === "M" ? 0 : a.person.sex === "F" ? 1 : 2) -
        (b.person.sex === "M" ? 0 : b.person.sex === "F" ? 1 : 2) ||
      byBirth(a.person, b.person)
  );
  const parentOrder = new Map(parentList.map((r, i) => [r.person.id, i]));
  const childList = build("child", children).sort((a, b) => byBirth(a.person, b.person));
  const childOrder = new Map(childList.map((r, i) => [r.person.id, i]));

  const view: FamilyView = {
    person,
    parents: parentList,
    grandparents: build("grandparent", grandparents).sort(
      (a, b) =>
        (parentOrder.get(a.via ?? "") ?? 0) - (parentOrder.get(b.via ?? "") ?? 0) ||
        (a.person.sex === "M" ? 0 : 1) - (b.person.sex === "M" ? 0 : 1) ||
        byBirth(a.person, b.person)
    ),
    spouses: build("spouse", spouses).sort(
      (a, b) =>
        (SPOUSE_ORDER[a.qualifier ?? ""] ?? 3) - (SPOUSE_ORDER[b.qualifier ?? ""] ?? 3) ||
        rank(a) - rank(b) ||
        byBirth(a.person, b.person)
    ),
    siblings: build("sibling", siblings).sort((a, b) => byBirth(a.person, b.person)),
    children: childList,
    grandchildren: build("grandchild", grandchildren).sort(
      (a, b) =>
        (childOrder.get(a.via ?? "") ?? 0) - (childOrder.get(b.via ?? "") ?? 0) ||
        byBirth(a.person, b.person)
    ),
    links: [],
  };

  // Links among the people shown, for drawing the diagram.
  const seen = new Set<string>();
  for (const e of [...own, ...around, ...siblingParentEdges, ...gpSpouseEdges]) {
    const key = `${e.person_a}|${e.person_b}|${e.type}`;
    if (seen.has(key) || !placed.has(e.person_a) || !placed.has(e.person_b)) continue;
    seen.add(key);
    const level = levelOf(e);
    view.links.push({
      from: e.person_a,
      to: e.person_b,
      type: e.type,
      qualifier: e.qualifier,
      level,
      possible: isTentative(level),
    });
  }
  return view;
}

// ---------------------------------------------------------------------------
// evidence (migrations/0005_relationship_evidence.sql)

export interface EvidenceRow {
  id: number;
  rel_id: string;
  source_type: "obituary" | "vital_record" | "census" | "cemetery" | "newspaper" | "church" | "other";
  obituary_id: string | null;
  citation: string;
  url: string | null;
  quote: string | null;
  verdict: "supports" | "contradicts";
  source_class: "original" | "derivative" | "authored" | null;
  information: "primary" | "secondary" | "undetermined" | null;
  evidence: "direct" | "indirect" | "negative";
  added_by: string;
  added_at: string;
  /** From the obituary, when the source is one in this archive. */
  obituary_name: string | null;
  obituary_date: string | null;
}

/** Every relationship id behind the relatives on a page. */
export function relIdsOf(relatives: Relative[]): string[] {
  const ids = new Set<string>();
  for (const r of relatives) for (const l of r.links) if (l.relId) ids.add(l.relId);
  return [...ids];
}

/**
 * Evidence rows for the given relationships only (the links on one page),
 * keyed by rel_id: supporting evidence first, then contradicting.
 */
export async function getRelationshipEvidence(
  relIds: string[]
): Promise<Map<string, EvidenceRow[]>> {
  const found = new Map<string, EvidenceRow[]>();
  const lists = await Promise.all(
    chunks([...new Set(relIds)]).map((chunk) =>
      all<EvidenceRow>(
        `SELECT e.*, o.name AS obituary_name,
                COALESCE(o.passing_date, substr(o.source_created_at, 1, 10)) AS obituary_date
         FROM relationship_evidence e
         LEFT JOIN obituaries o ON o.id = e.obituary_id
         WHERE e.rel_id IN (${placeholders(chunk.length)})
         ORDER BY e.rel_id, e.verdict = 'contradicts', e.evidence <> 'direct', e.id
         LIMIT 5000`,
        chunk
      )
    )
  );
  for (const rows of lists) {
    for (const r of rows) {
      const list = found.get(r.rel_id) ?? [];
      list.push(r);
      found.set(r.rel_id, list);
    }
  }
  return found;
}

// ---------------------------------------------------------------------------
// expandable tree: one generation at a time, loaded as the reader opens it

/** A person as drawn on a tree card, with what lies beyond them. */
export interface TreeCard {
  id: string;
  name: string;
  years: string | null;
  sex: "M" | "F" | null;
  /** Linked parents and children (not disproven): whether an arrow can open more. */
  parentCount: number;
  childCount: number;
}

export interface TreeEdge {
  id: string;
  level: ShownLevel;
  qualifier: Qualifier | null;
}

/** A child, with the other parent the reader would expect beside the person. */
export interface TreeChildEdge extends TreeEdge {
  otherParent: string | null;
  /** The child's own spouses and partners, drawn beside them when they are shown. */
  spouses: TreeEdge[];
}

/** One person's immediate family: everything an arrow on their card opens. */
export interface TreeFamily {
  id: string;
  parents: TreeEdge[];
  /** Spouses first, then co-parents with no recorded marriage (`level` null). */
  partners: (Omit<TreeEdge, "level"> & { level: ShownLevel | null })[];
  children: TreeChildEdge[];
}

export interface TreeChunk {
  people: Record<string, TreeCard>;
  families: Record<string, TreeFamily>;
}

/** At most this many families per request (the API's limit too). */
export const TREE_BATCH = 24;

function treeYears(p: PersonRow): string | null {
  const by = p.birth_date?.slice(0, 4);
  const dy = p.death_date?.slice(0, 4);
  if (by && dy) return `${by} – ${dy}`;
  if (dy) return `d. ${dy}`;
  if (by) return p.is_deceased === 1 ? `${by} – ?` : `b. ${by}`;
  return p.is_deceased === 1 ? "Deceased" : null;
}

async function parentChildCounts(
  ids: string[]
): Promise<{ parents: Map<string, number>; children: Map<string, number> }> {
  const parents = new Map<string, number>();
  const children = new Map<string, number>();
  const jobs = chunks([...new Set(ids)]).flatMap((chunk) =>
    (
      [
        ["person_b", parents],
        ["person_a", children],
      ] as const
    ).map(async ([col, into]) => {
      const rows = await all<{ id: string; n: number }>(
        `SELECT ${col} AS id, COUNT(*) AS n FROM relationships
         WHERE ${col} IN (${placeholders(chunk.length)}) AND type = 'parent'
           AND (proof_level IS NULL OR proof_level <> 'disproven')
         GROUP BY ${col}`,
        chunk
      );
      for (const r of rows) into.set(r.id, r.n);
    })
  );
  await Promise.all(jobs);
  return { parents, children };
}

const sexOrder = (p: PersonRow | undefined) => (p?.sex === "M" ? 0 : p?.sex === "F" ? 1 : 2);

/**
 * The immediate family of each of `ids` — parents, spouses and co-parents,
 * children — plus a card for everyone named, with counts that say whether
 * their own arrows lead anywhere. Three or four indexed queries per batch,
 * however large the connected tree around them is.
 */
export async function getTreeFamilies(ids: string[]): Promise<TreeChunk> {
  const want = [...new Set(ids)].slice(0, TREE_BATCH);
  const own = await edgesTouching(want);
  const families = new Map<string, TreeFamily>(
    want.map((id) => [id, { id, parents: [], partners: [], children: [] }])
  );
  const step = (e: RelationshipRow, other: string): TreeEdge => ({
    id: other,
    level: levelOf(e),
    qualifier: e.qualifier,
  });
  const childIds = new Set<string>();
  for (const e of own) {
    for (const id of [e.person_a, e.person_b]) {
      const f = families.get(id);
      if (!f) continue;
      const other = e.person_a === id ? e.person_b : e.person_a;
      if (other === id) continue;
      if (e.type === "parent" && e.person_b === id) f.parents.push(step(e, other));
      else if (e.type === "parent") {
        f.children.push({ ...step(e, other), otherParent: null, spouses: [] });
        childIds.add(other);
      } else if (e.type === "spouse") f.partners.push(step(e, other));
    }
  }

  // The children's other parents, so each child hangs from the right couple,
  // and their spouses, so opening a generation shows each child's marriage.
  const childEdges = await edgesTouching([...childIds], ["parent", "spouse"]);
  const parentsOfChild = new Map<string, Map<string, RelationshipRow>>();
  const spousesOfChild = new Map<string, TreeEdge[]>();
  for (const e of childEdges) {
    if (e.type === "spouse") {
      for (const [a, b] of [
        [e.person_a, e.person_b],
        [e.person_b, e.person_a],
      ]) {
        if (!childIds.has(a) || a === b) continue;
        const list = spousesOfChild.get(a) ?? [];
        list.push(step(e, b));
        spousesOfChild.set(a, list);
      }
      continue;
    }
    if (e.type !== "parent") continue;
    const m = parentsOfChild.get(e.person_b) ?? new Map<string, RelationshipRow>();
    m.set(e.person_a, e);
    parentsOfChild.set(e.person_b, m);
  }
  for (const f of families.values()) {
    const partnerIds = new Set(f.partners.map((p) => p.id));
    for (const c of f.children) {
      c.spouses = spousesOfChild.get(c.id) ?? [];
      const others = [...(parentsOfChild.get(c.id)?.entries() ?? [])].filter(
        ([pid, e]) => pid !== f.id && e.qualifier !== "step"
      );
      const spouse = others.find(([pid]) => partnerIds.has(pid));
      const pick = spouse ?? (others.length === 1 ? others[0] : undefined);
      if (!pick) continue;
      c.otherParent = pick[0];
      if (!partnerIds.has(pick[0])) {
        f.partners.push({ id: pick[0], level: null, qualifier: null });
        partnerIds.add(pick[0]);
      }
    }
  }

  const named = new Set<string>(want);
  for (const f of families.values()) {
    for (const x of [...f.parents, ...f.partners, ...f.children]) named.add(x.id);
    for (const c of f.children) for (const s of c.spouses) named.add(s.id);
  }
  const [people, counts] = await Promise.all([getPeople([...named]), parentChildCounts([...named])]);

  const out: TreeChunk = { people: {}, families: {} };
  for (const id of named) {
    const p = people.get(id);
    if (!p) continue;
    out.people[id] = {
      id,
      name: p.display_name,
      years: treeYears(p),
      sex: p.sex === "M" || p.sex === "F" ? p.sex : null,
      parentCount: counts.parents.get(id) ?? 0,
      childCount: counts.children.get(id) ?? 0,
    };
  }
  const known = <T extends { id: string }>(xs: T[]) => xs.filter((x) => out.people[x.id]);
  for (const f of families.values()) {
    if (!out.people[f.id]) continue;
    const childOrder = (a: { id: string }, b: { id: string }) =>
      byBirth(people.get(a.id)!, people.get(b.id)!);
    // Spouses (current, partner, former), then co-parents with no marriage.
    const partnerOrder = (
      a: { id: string; level: ShownLevel | null; qualifier: Qualifier | null },
      b: { id: string; level: ShownLevel | null; qualifier: Qualifier | null }
    ) =>
      (a.level === null ? 1 : 0) - (b.level === null ? 1 : 0) ||
      (SPOUSE_ORDER[a.qualifier ?? ""] ?? 3) - (SPOUSE_ORDER[b.qualifier ?? ""] ?? 3) ||
      childOrder(a, b);
    out.families[f.id] = {
      id: f.id,
      // Birth parents first (father, mother), then step-parents and possibles.
      parents: known(f.parents).sort(
        (a, b) =>
          rank(a) - rank(b) ||
          sexOrder(people.get(a.id)) - sexOrder(people.get(b.id)) ||
          childOrder(a, b)
      ),
      partners: known(f.partners).sort(partnerOrder),
      children: known(f.children)
        .sort(childOrder)
        .map((c) => ({ ...c, spouses: known(c.spouses).sort(partnerOrder) })),
    };
  }
  return out;
}

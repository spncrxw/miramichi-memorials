import type { D1Database } from "@cloudflare/workers-types";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { memoTtl } from "@/lib/cache";

/**
 * Resting places (migrations/0004_cemeteries.sql). Built by
 * family/cemetery from the burial extractions; these queries only read.
 * Every query is one indexed lookup with a LIMIT and at most two bound
 * parameters.
 */

type SqlValue = string | number | null;

async function all<T>(sql: string, args: SqlValue[] = []): Promise<T[]> {
  const { env } = await getCloudflareContext({ async: true });
  const db: D1Database = env.DB;
  const res = await db.prepare(sql).bind(...args).all<T>();
  return res.results;
}

async function one<T>(sql: string, args: SqlValue[] = []): Promise<T | null> {
  return (await all<T>(sql, args))[0] ?? null;
}

export type BurialStatus = "interred" | "later" | "cremated" | "scattered" | "columbarium" | "unknown";

export interface CemeteryRow {
  id: string;
  slug: string;
  name: string;
  community: string | null;
  aliases: string; // JSON array of strings
  burial_count: number;
}

export function parseAliases(c: Pick<CemeteryRow, "aliases">): string[] {
  try {
    const v: unknown = JSON.parse(c.aliases);
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// one obituary's resting place

export interface Burial {
  status: BurialStatus;
  cemetery_raw: string | null;
  community_raw: string | null;
  detail: string | null;
  cemetery: Pick<CemeteryRow, "slug" | "name" | "community"> | null;
}

export async function getBurial(obituaryId: string): Promise<Burial | null> {
  const row = await one<{
    status: BurialStatus;
    cemetery_raw: string | null;
    community_raw: string | null;
    detail: string | null;
    slug: string | null;
    name: string | null;
    community: string | null;
  }>(
    `SELECT b.status, b.cemetery_raw, b.community_raw, b.detail,
            c.slug, c.name, c.community
     FROM burials b LEFT JOIN cemeteries c ON c.id = b.cemetery_id
     WHERE b.obituary_id = ?`,
    [obituaryId]
  );
  if (!row) return null;
  return {
    status: row.status,
    cemetery_raw: row.cemetery_raw,
    community_raw: row.community_raw,
    detail: row.detail,
    cemetery: row.slug && row.name ? { slug: row.slug, name: row.name, community: row.community } : null,
  };
}

function capitalize(s: string): string {
  const t = s.trim().replace(/'/g, "’");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** What to say about a resting place, or null when the notice doesn't say. */
export interface RestingPlace {
  /** A cemetery page to link to. */
  href: string | null;
  /** "St. Michael’s Cemetery, Chatham", or the status in words. */
  text: string;
  /** "interment at a later date", "columbarium", "spring interment"… */
  note: string | null;
}

export function describeResting(b: Burial | null): RestingPlace | null {
  if (!b) return null;
  const detail = b.detail?.trim() || null;
  if (b.cemetery) {
    const note =
      b.status === "later"
        ? detail && /spring|later|summer|future/i.test(detail)
          ? detail
          : "interment at a later date"
        : b.status === "columbarium"
          ? "columbarium"
          : null;
    return {
      href: `/cemetery/${b.cemetery.slug}`,
      text: [b.cemetery.name, b.cemetery.community].filter(Boolean).join(", "),
      note,
    };
  }
  if (b.cemetery_raw) {
    // Named, but not linked: a generic name ("parish cemetery") or one
    // shared by cemeteries in several places. Say it as written.
    const place = [capitalize(b.cemetery_raw), b.community_raw?.trim()].filter(Boolean).join(", ");
    return {
      href: null,
      text: place,
      note: b.status === "later" ? "interment at a later date" : b.status === "columbarium" ? "columbarium" : null,
    };
  }
  switch (b.status) {
    case "later":
      return { href: null, text: "Interment later", note: detail };
    case "cremated":
      return { href: null, text: "Cremated", note: null };
    case "scattered":
      return { href: null, text: detail ? `Ashes scattered — ${detail}` : "Ashes scattered", note: null };
    case "columbarium":
      return { href: null, text: "Ashes placed in a columbarium", note: null };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// cemeteries

export async function getCemeteryBySlug(slug: string): Promise<CemeteryRow | null> {
  return one<CemeteryRow>("SELECT * FROM cemeteries WHERE slug = ?", [slug]);
}

export type CemeterySummary = Pick<CemeteryRow, "slug" | "name" | "community" | "burial_count">;

async function listCemeteriesUncached(): Promise<CemeterySummary[]> {
  return all<CemeterySummary>(
    `SELECT slug, name, community, burial_count FROM cemeteries
     ORDER BY community COLLATE NOCASE, name COLLATE NOCASE
     LIMIT 3000`
  );
}

/** Cached: the list changes when the pipeline runs, not per request. */
export const listCemeteries = memoTtl(listCemeteriesUncached, 10 * 60 * 1000);

export interface Interment {
  obituary_id: string;
  status: BurialStatus;
  /** Name as the obituary gives it, or the tree's display name. */
  name: string;
  surname: string;
  given: string;
  birth_date: string | null;
  death_date: string | null;
  /** Their page in the family tree, if they're in it. */
  person_id: string | null;
}

/** Upper bound for one cemetery page; the biggest hold a few hundred. */
export const MAX_INTERMENTS = 5000;

/** Everyone known to rest in a cemetery, sorted by surname, then given names. */
export async function listInterments(cemeteryId: string): Promise<Interment[]> {
  const rows = await all<{
    obituary_id: string;
    status: BurialStatus;
    name: string;
    birth_date: string | null;
    passing_date: string | null;
    person_id: string | null;
    display_name: string | null;
    surname: string | null;
    given_names: string | null;
    p_birth: string | null;
    p_death: string | null;
  }>(
    `SELECT b.obituary_id, b.status, o.name, o.birth_date, o.passing_date,
            p.id AS person_id, p.display_name, p.surname, p.given_names,
            p.birth_date AS p_birth, p.death_date AS p_death
     FROM burials b
     JOIN obituaries o ON o.id = b.obituary_id
     LEFT JOIN people p ON p.obituary_id = b.obituary_id
     WHERE b.cemetery_id = ?
     LIMIT ?`,
    [cemeteryId, MAX_INTERMENTS]
  );
  const seen = new Set<string>();
  const out: Interment[] = [];
  for (const r of rows) {
    if (seen.has(r.obituary_id)) continue; // two tree people on one notice: keep the first
    seen.add(r.obituary_id);
    const parsed = splitName(r.name);
    out.push({
      obituary_id: r.obituary_id,
      status: r.status,
      name: r.display_name ?? r.name,
      surname: r.surname ?? parsed.surname,
      given: r.given_names ?? parsed.given,
      birth_date: r.p_birth ?? r.birth_date,
      death_date: r.p_death ?? r.passing_date,
      person_id: r.person_id,
    });
  }
  return out.sort(
    (a, b) =>
      sortKey(a.surname).localeCompare(sortKey(b.surname)) ||
      sortKey(a.given).localeCompare(sortKey(b.given)) ||
      (a.death_date ?? "").localeCompare(b.death_date ?? "")
  );
}

// ---------------------------------------------------------------------------
// names

const SUFFIX = /^(jr|sr|ii|iii|iv|md|phd|rn|cd|qc|esq)\.?$/i;
const PARTICLE = new Set(["st", "st.", "saint", "ste", "ste.", "de", "la", "le", "du", "van", "von", "des", "da", "di", "mac", "mc"]);
const TITLE = /^(mr|mrs|ms|miss|dr|rev|reverend|father|fr|sister|sr|capt|captain|sgt|cpl|lt|col|hon)\.?$/i;

/** "Barbara H. (MacLean) Snell" → { given: "Barbara H.", surname: "Snell" }. */
export function splitName(name: string): { given: string; surname: string } {
  const clean = name
    .replace(/\([^)]*\)/g, " ")
    .replace(/["“”][^"“”]*["“”]/g, " ")
    .split(",")[0]
    .trim();
  const words = clean.split(/\s+/).filter(Boolean);
  while (words.length > 1 && SUFFIX.test(words[words.length - 1])) words.pop();
  while (words.length > 1 && TITLE.test(words[0])) words.shift();
  if (words.length <= 1) return { given: "", surname: words[0] ?? name };
  let cut = words.length - 1;
  if (cut > 1 && PARTICLE.has(words[cut - 1].toLowerCase())) cut--;
  return { given: words.slice(0, cut).join(" "), surname: words.slice(cut).join(" ") };
}

/** Phone-book order: accents and punctuation ignored, Mc filed with Mac. */
export function sortKey(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/^mc(?=[a-z])/, "mac")
    .replace(/\s+/g, " ")
    .trim();
}

/** The A–Z heading a surname files under. */
export function surnameLetter(surname: string): string {
  const c = sortKey(surname).charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : "#";
}

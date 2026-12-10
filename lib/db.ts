import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { memoTtl } from "@/lib/cache";

/**
 * Storage: Cloudflare D1, bound to the Worker as `DB` (see alchemy.run.ts).
 * The schema lives in migrations/, applied by Alchemy on deploy and emulated
 * locally by `alchemy dev`.
 */

type SqlValue = string | number | null;
type InArgs = SqlValue[];

interface Statement {
  sql: string;
  args: InArgs;
}

interface RunResult {
  rowsAffected: number;
  lastInsertRowid: number;
}

export interface ObituaryRow {
  id: string;
  source: string;
  source_id: string;
  name: string;
  funeral_home: string;
  image_url: string | null;
  body_html: string | null;
  body_text: string | null;
  birth_date: string | null;
  passing_date: string | null;
  funeral_date: string | null;
  funeral_time: string | null;
  service_location: string | null;
  resting: string | null;
  visitation: string | null;
  source_url: string | null;
  source_created_at: string | null;
  enriched_at: string | null;
  enrich_status: string | null;
  image_id: string | null;
  image_status: string | null;
  first_seen_at: string;
  last_synced_at: string;
}

async function getDb(): Promise<D1Database> {
  const { env } = await getCloudflareContext({ async: true });
  return env.DB;
}

function prepare(db: D1Database, sql: string, args: InArgs): D1PreparedStatement {
  return db.prepare(sql).bind(...args);
}

async function all<T>(sql: string, args: InArgs = []): Promise<T[]> {
  const db = await getDb();
  const res = await prepare(db, sql, args).all<T>();
  return res.results;
}

async function one<T>(sql: string, args: InArgs = []): Promise<T | null> {
  const rows = await all<T>(sql, args);
  return rows[0] ?? null;
}

export async function run(sql: string, args: InArgs = []): Promise<RunResult> {
  const db = await getDb();
  const res = await prepare(db, sql, args).run();
  return { rowsAffected: res.meta.changes, lastInsertRowid: res.meta.last_row_id };
}

/** Run several writes in one round trip, as a single implicit transaction. */
async function batch(stmts: Statement[]): Promise<void> {
  if (stmts.length === 0) return;
  const db = await getDb();
  await db.batch(stmts.map((s) => prepare(db, s.sql, s.args)));
}

/** D1 caps bound parameters per statement at 100. */
const MAX_PARAMS = 90;

// ---------------------------------------------------------------------------
// sync state

export async function getSyncState(key: string): Promise<string | null> {
  const row = await one<{ value: string }>(
    "SELECT value FROM sync_state WHERE key = ?",
    [key]
  );
  return row?.value ?? null;
}

export async function setSyncState(key: string, value: string) {
  await run(
    "INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [key, value]
  );
}

// ---------------------------------------------------------------------------
// writes

export interface UpsertObituary {
  id: string;
  source: string;
  source_id: string;
  name: string;
  funeral_home: string;
  image_url: string | null;
  body_html: string | null;
  body_text: string | null;
  birth_date: string | null;
  passing_date: string | null;
  funeral_date: string | null;
  funeral_time: string | null;
  service_location: string | null;
  resting: string | null;
  visitation: string | null;
  source_url: string | null;
  source_created_at: string | null;
}

export async function getObituariesByIds(
  ids: string[]
): Promise<Map<string, ObituaryRow>> {
  const found = new Map<string, ObituaryRow>();
  for (let i = 0; i < ids.length; i += MAX_PARAMS) {
    const chunk = ids.slice(i, i + MAX_PARAMS);
    const placeholders = chunk.map(() => "?").join(",");
    const rows = await all<ObituaryRow>(
      `SELECT * FROM obituaries WHERE id IN (${placeholders})`,
      chunk
    );
    for (const r of rows) found.set(r.id, r);
  }
  return found;
}

/**
 * SET fragment that forgets the stored portrait when image_url changes, so the
 * next sync copies the new one into Cloudflare Images (or shows initials when
 * the source dropped its photo). SET expressions read the row's old values.
 * Bind with portraitResetArgs.
 */
const RESET_PORTRAIT_IF_CHANGED = `
  image_status = CASE WHEN ? THEN image_status ELSE NULL END,
  image_id = CASE WHEN ? THEN image_id ELSE NULL END`;

/** `keepIfNull`: the statement leaves image_url alone when the new value is NULL. */
function portraitResetArgs(url: string | null, existing: string | null, keepIfNull = false) {
  const unchanged = (keepIfNull && url === null) || url === existing ? 1 : 0;
  return [unchanged, unchanged];
}

const UPSERT_FIELDS = [
  "name",
  "funeral_home",
  "image_url",
  "body_html",
  "body_text",
  "birth_date",
  "passing_date",
  "funeral_date",
  "funeral_time",
  "service_location",
  "resting",
  "visitation",
  "source_url",
  "source_created_at",
] as const;

/**
 * Merge an incoming record over an existing row. Enrichment (full text
 * scraped from a funeral home's own site) must survive re-syncs from feeds
 * that only carry the bare announcement: never let an empty feed body or a
 * generic listing URL clobber enriched content.
 */
function mergeIncoming(
  incoming: UpsertObituary,
  existing: ObituaryRow
): UpsertObituary {
  const merged = { ...incoming };
  const hadText = (existing.body_text ?? "").length > 0;
  const hasIncomingText = (incoming.body_text ?? "").length > 0;
  if (hadText && !hasIncomingText) {
    merged.body_html = existing.body_html;
    merged.body_text = existing.body_text;
  }
  if (existing.enriched_at) {
    if (!hasIncomingText) {
      merged.source_url = existing.source_url ?? incoming.source_url;
    }
    merged.image_url = incoming.image_url ?? existing.image_url;
    merged.birth_date = incoming.birth_date ?? existing.birth_date;
  }
  return merged;
}

function isChanged(o: UpsertObituary, existing: ObituaryRow): boolean {
  return UPSERT_FIELDS.some((f) => (o[f] ?? null) !== (existing[f] ?? null));
}

export interface BatchResult {
  added: number;
  updated: number;
  unchanged: number;
}

/** Upsert a page of records in one round trip batch. */
export async function upsertObituaries(
  records: UpsertObituary[]
): Promise<BatchResult> {
  const existing = await getObituariesByIds(records.map((r) => r.id));
  const now = new Date().toISOString();
  const stmts: Statement[] = [];
  const result: BatchResult = { added: 0, updated: 0, unchanged: 0 };

  for (const rec of records) {
    const prev = existing.get(rec.id);
    if (!prev) {
      result.added++;
      stmts.push({
        sql: `INSERT INTO obituaries (
          id, source, source_id, name, funeral_home, image_url, body_html, body_text,
          birth_date, passing_date, funeral_date, funeral_time, service_location,
          resting, visitation, source_url, source_created_at, first_seen_at, last_synced_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        args: [
          rec.id, rec.source, rec.source_id, rec.name, rec.funeral_home,
          rec.image_url, rec.body_html, rec.body_text, rec.birth_date,
          rec.passing_date, rec.funeral_date, rec.funeral_time,
          rec.service_location, rec.resting, rec.visitation, rec.source_url,
          rec.source_created_at, now, now,
        ],
      });
      continue;
    }
    const merged = mergeIncoming(rec, prev);
    if (!isChanged(merged, prev)) {
      result.unchanged++;
      continue;
    }
    result.updated++;
    stmts.push({
      sql: `UPDATE obituaries SET
        name = ?, funeral_home = ?, image_url = ?, body_html = ?, body_text = ?,
        birth_date = ?, passing_date = ?, funeral_date = ?, funeral_time = ?,
        service_location = ?, resting = ?, visitation = ?, source_url = ?,
        source_created_at = ?, last_synced_at = ?,
        ${RESET_PORTRAIT_IF_CHANGED}
      WHERE id = ?`,
      args: [
        merged.name, merged.funeral_home, merged.image_url, merged.body_html,
        merged.body_text, merged.birth_date, merged.passing_date,
        merged.funeral_date, merged.funeral_time, merged.service_location,
        merged.resting, merged.visitation, merged.source_url,
        merged.source_created_at, now,
        ...portraitResetArgs(merged.image_url, prev.image_url), rec.id,
      ],
    });
  }

  await batch(stmts);
  return result;
}

/** Apply scraped full text to an existing row. */
export async function applyEnrichment(
  id: string,
  fields: {
    body_html: string | null;
    body_text: string | null;
    source_url?: string | null;
    image_url?: string | null;
    birth_date?: string | null;
  },
  status: "done" | "notfound"
) {
  const now = new Date().toISOString();
  if (status === "notfound") {
    await run(
      "UPDATE obituaries SET enriched_at = ?, enrich_status = 'notfound' WHERE id = ?",
      [now, id]
    );
    return;
  }
  await run(
    `UPDATE obituaries SET
      body_html = ?, body_text = ?,
      source_url = COALESCE(?, source_url),
      image_url = COALESCE(?, image_url),
      birth_date = COALESCE(?, birth_date),
      enriched_at = ?, enrich_status = 'done', last_synced_at = ?,
      ${RESET_PORTRAIT_IF_CHANGED}
    WHERE id = ?`,
    [
      fields.body_html, fields.body_text, fields.source_url ?? null,
      fields.image_url ?? null, fields.birth_date ?? null, now, now,
      // Enrichment only supplies image_url when the row had none.
      ...portraitResetArgs(fields.image_url ?? null, null, true), id,
    ]
  );
}

export async function deleteObituary(id: string): Promise<number> {
  const res = await run("DELETE FROM obituaries WHERE id = ?", [id]);
  return res.rowsAffected;
}

export async function deleteObituariesBySourcePrefix(prefix: string): Promise<number> {
  const res = await run("DELETE FROM obituaries WHERE id LIKE ?", [`${prefix}%`]);
  return res.rowsAffected;
}

// ---------------------------------------------------------------------------
// reads

export async function countObituaries(): Promise<number> {
  const row = await one<{ n: number }>("SELECT COUNT(*) AS n FROM obituaries");
  return Number(row?.n ?? 0);
}

export interface ListOptions {
  q?: string;
  home?: string;
  year?: number;
  page?: number;
  perPage?: number;
}

export interface ListResult {
  rows: ObituaryRow[];
  total: number;
  page: number;
  perPage: number;
}

/** Escape a user query for FTS5 MATCH: quote each term, prefix-match the last. */
function toFtsQuery(q: string): string {
  const terms = q
    .split(/\s+/)
    .map((t) => t.replace(/["'*]/g, "").trim())
    .filter(Boolean);
  if (terms.length === 0) return "";
  return terms
    .map((t, i) => (i === terms.length - 1 ? `"${t}"*` : `"${t}"`))
    .join(" ");
}

const EFFECTIVE_DATE = "COALESCE(o.passing_date, substr(o.source_created_at, 1, 10))";

export async function listObituaries(opts: ListOptions = {}): Promise<ListResult> {
  const page = Math.max(1, opts.page ?? 1);
  const perPage = Math.min(60, Math.max(1, opts.perPage ?? 24));
  const offset = (page - 1) * perPage;

  const filters: string[] = [];
  const args: InArgs = [];

  if (opts.home) {
    filters.push("o.funeral_home = ?");
    args.push(opts.home);
  }
  if (opts.year) {
    filters.push(`substr(${EFFECTIVE_DATE}, 1, 4) = ?`);
    args.push(String(opts.year));
  }
  const fts = opts.q ? toFtsQuery(opts.q) : "";
  if (fts) {
    filters.push(
      "o.rowid IN (SELECT rowid FROM obituaries_fts WHERE obituaries_fts MATCH ?)"
    );
    args.push(fts);
  }

  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const orderBy = `ORDER BY ${EFFECTIVE_DATE} DESC, o.name ASC`;

  // Cards need an excerpt, not the whole obituary — keep the payload light.
  const cardColumns = `o.id, o.source, o.source_id, o.name, o.funeral_home,
    o.image_url, NULL AS body_html, substr(o.body_text, 1, 300) AS body_text,
    o.birth_date, o.passing_date, o.funeral_date, o.funeral_time,
    o.service_location, o.resting, o.visitation, o.source_url,
    o.source_created_at, o.enriched_at, o.enrich_status, o.image_id,
    o.image_status, o.first_seen_at,
    o.last_synced_at`;

  const [totalRow, rows] = await Promise.all([
    one<{ n: number }>(`SELECT COUNT(*) AS n FROM obituaries o ${where}`, args),
    all<ObituaryRow>(
      `SELECT ${cardColumns} FROM obituaries o ${where} ${orderBy} LIMIT ? OFFSET ?`,
      [...args, perPage, offset] as InArgs
    ),
  ]);

  return { rows, total: Number(totalRow?.n ?? 0), page, perPage };
}

export async function listSitemapEntries(): Promise<
  { id: string; last_synced_at: string }[]
> {
  return all<{ id: string; last_synced_at: string }>(
    `SELECT id, last_synced_at FROM obituaries o ORDER BY ${EFFECTIVE_DATE} DESC`
  );
}

export async function getObituary(id: string): Promise<ObituaryRow | null> {
  return one<ObituaryRow>("SELECT * FROM obituaries WHERE id = ?", [id]);
}

async function listFuneralHomesUncached(): Promise<
  { funeral_home: string; n: number }[]
> {
  const rows = await all<{ funeral_home: string; n: number }>(
    "SELECT funeral_home, COUNT(*) AS n FROM obituaries GROUP BY funeral_home ORDER BY n DESC"
  );
  return rows.map((r) => ({ ...r, n: Number(r.n) }));
}

/** Cached: the set of homes changes ~never. */
export const listFuneralHomes = memoTtl(listFuneralHomesUncached, 10 * 60 * 1000);

async function listYearsUncached(): Promise<{ year: string; n: number }[]> {
  const rows = await all<{ year: string; n: number }>(
    `SELECT substr(${EFFECTIVE_DATE}, 1, 4) AS year, COUNT(*) AS n
     FROM obituaries o
     WHERE ${EFFECTIVE_DATE} IS NOT NULL
     GROUP BY year HAVING year >= '1900' ORDER BY year DESC`
  );
  return rows.map((r) => ({ year: String(r.year), n: Number(r.n) }));
}

/** Cached: notice counts by year, newest first — powers the archive browser. */
export const listYears = memoTtl(listYearsUncached, 10 * 60 * 1000);

export interface ArchiveStats {
  total: number;
  earliestYear: string | null;
  withPortrait: number;
}

async function archiveStatsUncached(): Promise<ArchiveStats> {
  const row = await one<{ total: number; earliest: string | null; portraits: number }>(
    `SELECT COUNT(*) AS total,
            MIN(CASE WHEN ${EFFECTIVE_DATE} >= '1900' THEN substr(${EFFECTIVE_DATE},1,4) END) AS earliest,
            SUM(CASE WHEN image_url IS NOT NULL THEN 1 ELSE 0 END) AS portraits
     FROM obituaries o`
  );
  return {
    total: Number(row?.total ?? 0),
    earliestYear: row?.earliest ?? null,
    withPortrait: Number(row?.portraits ?? 0),
  };
}

/** Cached: totals move a few times a week. */
export const archiveStats = memoTtl(archiveStatsUncached, 10 * 60 * 1000);

/** Rows still missing full text that enrichment should try, oldest attempts first. */
export async function rowsNeedingEnrichment(
  funeralHome: string,
  sinceDate: string,
  limit: number
): Promise<ObituaryRow[]> {
  return all<ObituaryRow>(
    `SELECT o.* FROM obituaries o
     WHERE o.funeral_home = ?
       AND (o.body_text IS NULL OR length(o.body_text) < 40)
       AND ${EFFECTIVE_DATE} >= ?
       AND (
         o.enrich_status IS NULL
         OR (o.enrich_status = 'notfound' AND ${EFFECTIVE_DATE} >= date('now', '-30 days'))
       )
     ORDER BY ${EFFECTIVE_DATE} DESC
     LIMIT ?`,
    [funeralHome, sinceDate, limit]
  );
}

// ---------------------------------------------------------------------------
// portraits (Cloudflare Images)

/** Rows whose portrait hasn't been copied to Cloudflare Images yet. */
export async function rowsNeedingPortrait(
  limit: number,
  retryFailed: boolean
): Promise<Pick<ObituaryRow, "id" | "name" | "funeral_home" | "image_url" | "source_url">[]> {
  return all(
    `SELECT id, name, funeral_home, image_url, source_url FROM obituaries
     WHERE image_url IS NOT NULL
       AND (image_status IS NULL ${retryFailed ? "OR image_status = 'failed'" : ""})
     ORDER BY first_seen_at DESC
     LIMIT ?`,
    [limit]
  );
}

/** How many different people share this image URL (stock images are shared). */
export async function distinctNamesUsingImage(url: string): Promise<number> {
  const row = await one<{ n: number }>(
    "SELECT COUNT(DISTINCT name) AS n FROM obituaries WHERE image_url = ?",
    [url]
  );
  return Number(row?.n ?? 0);
}

export async function setPortrait(
  id: string,
  status: "stored" | "placeholder" | "failed",
  imageId: string | null
) {
  await run("UPDATE obituaries SET image_status = ?, image_id = ? WHERE id = ?", [
    status,
    imageId,
    id,
  ]);
}

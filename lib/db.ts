import { createClient, type Client, type InArgs } from "@libsql/client";
import path from "node:path";
import { memoTtl } from "@/lib/cache";

/**
 * Storage: SQLite either as a local file (development / self-hosted) or a
 * hosted Turso database (Vercel). Set TURSO_DATABASE_URL + TURSO_AUTH_TOKEN
 * to use the hosted mode; otherwise data/memorials.db is used.
 */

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
  first_seen_at: string;
  last_synced_at: string;
}

declare global {
  var __memorialsDb: Client | undefined;
  var __memorialsDbReady: Promise<void> | undefined;
}

function makeClient(): Client {
  const url = process.env.TURSO_DATABASE_URL;
  if (url) {
    return createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  }
  const file = path.join(process.cwd(), "data", "memorials.db");
  return createClient({ url: `file:${file}` });
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS obituaries (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    source_id TEXT NOT NULL,
    name TEXT NOT NULL,
    funeral_home TEXT NOT NULL,
    image_url TEXT,
    body_html TEXT,
    body_text TEXT,
    birth_date TEXT,
    passing_date TEXT,
    funeral_date TEXT,
    funeral_time TEXT,
    service_location TEXT,
    resting TEXT,
    visitation TEXT,
    source_url TEXT,
    source_created_at TEXT,
    enriched_at TEXT,
    enrich_status TEXT,
    first_seen_at TEXT NOT NULL,
    last_synced_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_obit_passing ON obituaries(passing_date DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_obit_created ON obituaries(source_created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_obit_home ON obituaries(funeral_home)`,
  // Matches the listing ORDER BY exactly, so browse pages read a few index
  // entries instead of sorting every full row.
  `CREATE INDEX IF NOT EXISTS idx_obit_effective
     ON obituaries(COALESCE(passing_date, substr(source_created_at, 1, 10)) DESC, name ASC)`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS obituaries_fts USING fts5(
    name, body_text,
    content='obituaries',
    content_rowid='rowid',
    tokenize='unicode61 remove_diacritics 2'
  )`,
  `CREATE TRIGGER IF NOT EXISTS obituaries_ai AFTER INSERT ON obituaries BEGIN
    INSERT INTO obituaries_fts(rowid, name, body_text)
    VALUES (new.rowid, new.name, new.body_text);
  END`,
  `CREATE TRIGGER IF NOT EXISTS obituaries_ad AFTER DELETE ON obituaries BEGIN
    INSERT INTO obituaries_fts(obituaries_fts, rowid, name, body_text)
    VALUES ('delete', old.rowid, old.name, old.body_text);
  END`,
  `CREATE TRIGGER IF NOT EXISTS obituaries_au AFTER UPDATE ON obituaries BEGIN
    INSERT INTO obituaries_fts(obituaries_fts, rowid, name, body_text)
    VALUES ('delete', old.rowid, old.name, old.body_text);
    INSERT INTO obituaries_fts(rowid, name, body_text)
    VALUES (new.rowid, new.name, new.body_text);
  END`,
  `CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sync_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    mode TEXT NOT NULL,
    added INTEGER DEFAULT 0,
    updated INTEGER DEFAULT 0,
    error TEXT
  )`,
];

/** Columns added after the first release; applied idempotently for databases
 * created before they existed. */
const COLUMN_MIGRATIONS = [
  `ALTER TABLE obituaries ADD COLUMN birth_date TEXT`,
  `ALTER TABLE obituaries ADD COLUMN enriched_at TEXT`,
  `ALTER TABLE obituaries ADD COLUMN enrich_status TEXT`,
];

async function ensureSchema(client: Client) {
  if (!process.env.TURSO_DATABASE_URL) {
    // Local file mode: several processes (dev server, CLI sync) may write
    // concurrently; wait for locks instead of failing with SQLITE_BUSY.
    await client.execute("PRAGMA busy_timeout = 10000");
  }
  // One cheap probe instead of ~13 DDL round trips on every cold start: the
  // enrich columns and the listing-sort index are the newest schema objects —
  // when both exist, everything older does too.
  try {
    const probe = await client.batch(
      [
        "SELECT enrich_status FROM obituaries LIMIT 1",
        "SELECT 1 FROM sqlite_master WHERE name = 'idx_obit_effective'",
      ],
      "read"
    );
    if (probe[1].rows.length > 0) return;
  } catch {
    // Missing table or column — fall through to the full DDL below.
  }
  for (const sql of SCHEMA) {
    await client.execute(sql);
  }
  for (const sql of COLUMN_MIGRATIONS) {
    try {
      await client.execute(sql);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!/duplicate column/i.test(msg)) throw e;
    }
  }
}

export async function getDb(): Promise<Client> {
  if (!globalThis.__memorialsDb) {
    globalThis.__memorialsDb = makeClient();
    globalThis.__memorialsDbReady = ensureSchema(globalThis.__memorialsDb);
  }
  await globalThis.__memorialsDbReady;
  return globalThis.__memorialsDb;
}

async function all<T>(sql: string, args: InArgs = []): Promise<T[]> {
  const db = await getDb();
  const res = await db.execute({ sql, args });
  return res.rows as unknown as T[];
}

async function one<T>(sql: string, args: InArgs = []): Promise<T | null> {
  const rows = await all<T>(sql, args);
  return rows[0] ?? null;
}

export async function run(sql: string, args: InArgs = []) {
  const db = await getDb();
  return db.execute({ sql, args });
}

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
  if (ids.length === 0) return new Map();
  const placeholders = ids.map(() => "?").join(",");
  const rows = await all<ObituaryRow>(
    `SELECT * FROM obituaries WHERE id IN (${placeholders})`,
    ids
  );
  return new Map(rows.map((r) => [r.id, r]));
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
  const db = await getDb();
  const existing = await getObituariesByIds(records.map((r) => r.id));
  const now = new Date().toISOString();
  const stmts: { sql: string; args: InArgs }[] = [];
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
        source_created_at = ?, last_synced_at = ?
      WHERE id = ?`,
      args: [
        merged.name, merged.funeral_home, merged.image_url, merged.body_html,
        merged.body_text, merged.birth_date, merged.passing_date,
        merged.funeral_date, merged.funeral_time, merged.service_location,
        merged.resting, merged.visitation, merged.source_url,
        merged.source_created_at, now, rec.id,
      ],
    });
  }

  if (stmts.length > 0) await db.batch(stmts, "write");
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
      enriched_at = ?, enrich_status = 'done', last_synced_at = ?
    WHERE id = ?`,
    [
      fields.body_html, fields.body_text, fields.source_url ?? null,
      fields.image_url ?? null, fields.birth_date ?? null, now, now, id,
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
    o.source_created_at, o.enriched_at, o.enrich_status, o.first_seen_at,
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

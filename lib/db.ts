import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export interface ObituaryRow {
  id: string;
  source: string;
  source_id: string;
  name: string;
  funeral_home: string;
  image_url: string | null;
  body_html: string | null;
  body_text: string | null;
  passing_date: string | null;
  funeral_date: string | null;
  funeral_time: string | null;
  service_location: string | null;
  resting: string | null;
  visitation: string | null;
  source_url: string | null;
  source_created_at: string | null;
  first_seen_at: string;
  last_synced_at: string;
}

const DB_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DB_DIR, "memorials.db");

declare global {
   
  var __memorialsDb: Database.Database | undefined;
}

function createDb(): Database.Database {
  fs.mkdirSync(DB_DIR, { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  migrate(db);
  return db;
}

function migrate(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS obituaries (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      source_id TEXT NOT NULL,
      name TEXT NOT NULL,
      funeral_home TEXT NOT NULL,
      image_url TEXT,
      body_html TEXT,
      body_text TEXT,
      passing_date TEXT,
      funeral_date TEXT,
      funeral_time TEXT,
      service_location TEXT,
      resting TEXT,
      visitation TEXT,
      source_url TEXT,
      source_created_at TEXT,
      first_seen_at TEXT NOT NULL,
      last_synced_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_obit_passing ON obituaries(passing_date DESC);
    CREATE INDEX IF NOT EXISTS idx_obit_created ON obituaries(source_created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_obit_home ON obituaries(funeral_home);

    CREATE VIRTUAL TABLE IF NOT EXISTS obituaries_fts USING fts5(
      name, body_text,
      content='obituaries',
      content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2'
    );

    CREATE TRIGGER IF NOT EXISTS obituaries_ai AFTER INSERT ON obituaries BEGIN
      INSERT INTO obituaries_fts(rowid, name, body_text)
      VALUES (new.rowid, new.name, new.body_text);
    END;
    CREATE TRIGGER IF NOT EXISTS obituaries_ad AFTER DELETE ON obituaries BEGIN
      INSERT INTO obituaries_fts(obituaries_fts, rowid, name, body_text)
      VALUES ('delete', old.rowid, old.name, old.body_text);
    END;
    CREATE TRIGGER IF NOT EXISTS obituaries_au AFTER UPDATE ON obituaries BEGIN
      INSERT INTO obituaries_fts(obituaries_fts, rowid, name, body_text)
      VALUES ('delete', old.rowid, old.name, old.body_text);
      INSERT INTO obituaries_fts(rowid, name, body_text)
      VALUES (new.rowid, new.name, new.body_text);
    END;

    CREATE TABLE IF NOT EXISTS sync_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      mode TEXT NOT NULL,
      added INTEGER DEFAULT 0,
      updated INTEGER DEFAULT 0,
      error TEXT
    );
  `);
}

export function getDb(): Database.Database {
  if (!globalThis.__memorialsDb) {
    globalThis.__memorialsDb = createDb();
  }
  return globalThis.__memorialsDb;
}

export function getSyncState(key: string): string | null {
  const row = getDb()
    .prepare("SELECT value FROM sync_state WHERE key = ?")
    .get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setSyncState(key: string, value: string) {
  getDb()
    .prepare(
      "INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    )
    .run(key, value);
}

export interface UpsertObituary {
  id: string;
  source: string;
  source_id: string;
  name: string;
  funeral_home: string;
  image_url: string | null;
  body_html: string | null;
  body_text: string | null;
  passing_date: string | null;
  funeral_date: string | null;
  funeral_time: string | null;
  service_location: string | null;
  resting: string | null;
  visitation: string | null;
  source_url: string | null;
  source_created_at: string | null;
}

/** Returns "added" | "updated" | "unchanged". */
export function upsertObituary(o: UpsertObituary): "added" | "updated" | "unchanged" {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = db
    .prepare("SELECT * FROM obituaries WHERE id = ?")
    .get(o.id) as ObituaryRow | undefined;

  if (!existing) {
    db.prepare(
      `INSERT INTO obituaries (
        id, source, source_id, name, funeral_home, image_url, body_html, body_text,
        passing_date, funeral_date, funeral_time, service_location, resting, visitation,
        source_url, source_created_at, first_seen_at, last_synced_at
      ) VALUES (
        @id, @source, @source_id, @name, @funeral_home, @image_url, @body_html, @body_text,
        @passing_date, @funeral_date, @funeral_time, @service_location, @resting, @visitation,
        @source_url, @source_created_at, @first_seen_at, @last_synced_at
      )`
    ).run({ ...o, first_seen_at: now, last_synced_at: now });
    return "added";
  }

  const changed =
    existing.name !== o.name ||
    existing.body_html !== o.body_html ||
    existing.image_url !== o.image_url ||
    existing.passing_date !== o.passing_date ||
    existing.funeral_date !== o.funeral_date ||
    existing.funeral_time !== o.funeral_time ||
    existing.service_location !== o.service_location ||
    existing.resting !== o.resting ||
    existing.visitation !== o.visitation ||
    existing.source_url !== o.source_url;

  if (!changed) return "unchanged";

  db.prepare(
    `UPDATE obituaries SET
      name = @name, funeral_home = @funeral_home, image_url = @image_url,
      body_html = @body_html, body_text = @body_text, passing_date = @passing_date,
      funeral_date = @funeral_date, funeral_time = @funeral_time,
      service_location = @service_location, resting = @resting, visitation = @visitation,
      source_url = @source_url, source_created_at = @source_created_at,
      last_synced_at = @last_synced_at
    WHERE id = @id`
  ).run({ ...o, last_synced_at: now });
  return "updated";
}

export function deleteObituary(id: string) {
  getDb().prepare("DELETE FROM obituaries WHERE id = ?").run(id);
}

export function hasObituary(id: string): boolean {
  return !!getDb().prepare("SELECT 1 FROM obituaries WHERE id = ?").get(id);
}

export function countObituaries(): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) AS n FROM obituaries")
    .get() as { n: number };
  return row.n;
}

export interface ListOptions {
  q?: string;
  home?: string;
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
    .map((t) => t.replace(/["']/g, "").trim())
    .filter(Boolean);
  if (terms.length === 0) return "";
  return terms
    .map((t, i) => (i === terms.length - 1 ? `"${t}"*` : `"${t}"`))
    .join(" ");
}

export function listObituaries(opts: ListOptions = {}): ListResult {
  const db = getDb();
  const page = Math.max(1, opts.page ?? 1);
  const perPage = Math.min(60, Math.max(1, opts.perPage ?? 24));
  const offset = (page - 1) * perPage;

  const filters: string[] = [];
  const params: Record<string, unknown> = {};

  if (opts.home) {
    filters.push("o.funeral_home = @home");
    params.home = opts.home;
  }

  const fts = opts.q ? toFtsQuery(opts.q) : "";

  if (fts) {
    filters.push(
      "o.rowid IN (SELECT rowid FROM obituaries_fts WHERE obituaries_fts MATCH @fts)"
    );
    params.fts = fts;
  }

  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  // Newest first; records without a passing date sort by when the source posted them.
  const orderBy =
    "ORDER BY COALESCE(o.passing_date, substr(o.source_created_at, 1, 10)) DESC, o.name ASC";

  const total = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM obituaries o ${where}`)
      .get(params) as { n: number }
  ).n;

  const rows = db
    .prepare(
      `SELECT o.* FROM obituaries o ${where} ${orderBy} LIMIT @limit OFFSET @offset`
    )
    .all({ ...params, limit: perPage, offset }) as ObituaryRow[];

  return { rows, total, page, perPage };
}

export function getObituary(id: string): ObituaryRow | null {
  return (
    (getDb()
      .prepare("SELECT * FROM obituaries WHERE id = ?")
      .get(id) as ObituaryRow | undefined) ?? null
  );
}

export function listFuneralHomes(): { funeral_home: string; n: number }[] {
  return getDb()
    .prepare(
      "SELECT funeral_home, COUNT(*) AS n FROM obituaries GROUP BY funeral_home ORDER BY n DESC"
    )
    .all() as { funeral_home: string; n: number }[];
}

export function recentObituaries(limit = 8): ObituaryRow[] {
  return getDb()
    .prepare(
      `SELECT * FROM obituaries
       ORDER BY COALESCE(passing_date, substr(source_created_at, 1, 10)) DESC, name ASC
       LIMIT ?`
    )
    .all(limit) as ObituaryRow[];
}

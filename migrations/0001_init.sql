-- Initial D1 schema, carried over unchanged from the Turso/libSQL database.

CREATE TABLE IF NOT EXISTS obituaries (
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
);

CREATE INDEX IF NOT EXISTS idx_obit_passing ON obituaries(passing_date DESC);
CREATE INDEX IF NOT EXISTS idx_obit_created ON obituaries(source_created_at DESC);
CREATE INDEX IF NOT EXISTS idx_obit_home ON obituaries(funeral_home);

-- Matches the listing ORDER BY exactly, so browse pages read a few index
-- entries instead of sorting every full row.
CREATE INDEX IF NOT EXISTS idx_obit_effective
  ON obituaries(COALESCE(passing_date, substr(source_created_at, 1, 10)) DESC, name ASC);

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

CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS sync_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  mode TEXT NOT NULL,
  added INTEGER DEFAULT 0,
  updated INTEGER DEFAULT 0,
  error TEXT
);

-- Resting places: where each obituary's subject was (or will be) laid to rest.
--
-- Pipeline (family/cemetery/, docs in family/cemetery/README.md):
--   1. burial extraction (family/BURIAL.md): one record per obituary with a
--      status and the cemetery and community as written.
--   2. normalization: the many spellings of one cemetery folded into one
--      `cemeteries` row; generic or ambiguous names stay unlinked
--      (burials.cemetery_id NULL, the text kept in cemetery_raw).
-- Both tables are replaced wholesale by family/work/cemeteries.sql.

CREATE TABLE IF NOT EXISTS cemeteries (
  id TEXT PRIMARY KEY,             -- "c_" + stable hash of the cluster key
  slug TEXT NOT NULL UNIQUE,       -- URL: /cemetery/<slug>
  name TEXT NOT NULL,              -- "St. Michael’s Cemetery"
  community TEXT,                  -- "Chatham"; NULL when never stated
  aliases TEXT NOT NULL DEFAULT '[]', -- JSON array: the other ways it is written
  burial_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_cemeteries_community
  ON cemeteries(community COLLATE NOCASE, name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS burials (
  obituary_id TEXT PRIMARY KEY REFERENCES obituaries(id) ON DELETE CASCADE,
  status TEXT NOT NULL,            -- interred | later | cremated | scattered | columbarium | unknown
  cemetery_id TEXT REFERENCES cemeteries(id) ON DELETE SET NULL,
  cemetery_raw TEXT,               -- the cemetery as written in the extraction
  community_raw TEXT,              -- the community as written
  detail TEXT                      -- "spring interment", "ashes scattered at sea", …
);
-- "Everyone at cemetery X"; "cemetery of obituary Y" is the primary key.
CREATE INDEX IF NOT EXISTS idx_burials_cemetery ON burials(cemetery_id);

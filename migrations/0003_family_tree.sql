-- Family tree: a person graph built from the obituaries.
--
-- Pipeline (scripts/family/, docs in family/ARCHITECTURE.md):
--   1. extraction: each obituary's text -> obituary_extractions.data (JSON:
--      the subject plus every relative the text names).
--   2. resolution: subjects and mentions -> people (deduplicated), linked to
--      the obituaries they appear in (person_obituaries), with relationships
--      between people (relationships).
-- Everyone is shown, living or not. Links below the confirmed threshold are
-- still shown, marked as possible.

CREATE TABLE IF NOT EXISTS obituary_extractions (
  obituary_id TEXT PRIMARY KEY REFERENCES obituaries(id) ON DELETE CASCADE,
  data TEXT NOT NULL,              -- JSON, family/extraction.schema.json
  schema_version INTEGER NOT NULL,
  extractor TEXT NOT NULL,         -- e.g. "claude-sonnet-5-5 via herdr agent"
  extracted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,             -- "p_" + stable hash, see ARCHITECTURE.md
  display_name TEXT NOT NULL,      -- "Mary Ann (Smith) Jones"
  given_names TEXT,
  surname TEXT,                    -- surname at death / as last known
  maiden_name TEXT,
  nicknames TEXT,                  -- JSON array of strings
  sex TEXT,                        -- 'M' | 'F' | NULL (unknown)
  birth_date TEXT,                 -- YYYY-MM-DD, YYYY-MM or YYYY
  birth_place TEXT,
  death_date TEXT,
  death_place TEXT,
  residence TEXT,                  -- last known community, e.g. "Miramichi"
  is_deceased INTEGER,             -- 1 / 0 / NULL (unknown)
  obituary_id TEXT REFERENCES obituaries(id) ON DELETE SET NULL, -- their own obituary, if any
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_people_surname ON people(surname COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_people_maiden ON people(maiden_name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_people_obituary ON people(obituary_id);

-- Every obituary a person appears in: as its subject, or as a relative named
-- in it (with the relation as written, e.g. "son-in-law").
CREATE TABLE IF NOT EXISTS person_obituaries (
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  obituary_id TEXT NOT NULL REFERENCES obituaries(id) ON DELETE CASCADE,
  role TEXT NOT NULL,              -- 'subject' | 'mentioned'
  relation TEXT,                   -- relation to that obituary's subject, as written
  PRIMARY KEY (person_id, obituary_id, role)
);
CREATE INDEX IF NOT EXISTS idx_person_obits_obit ON person_obituaries(obituary_id);

-- Edges. 'parent': person_a is a parent of person_b. 'spouse' and 'sibling'
-- are symmetric and stored once with person_a < person_b.
CREATE TABLE IF NOT EXISTS relationships (
  person_a TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  person_b TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  type TEXT NOT NULL,              -- 'parent' | 'spouse' | 'sibling'
  qualifier TEXT,                  -- 'step' | 'half' | 'adoptive' | 'former' | 'partner' | NULL
  confidence REAL NOT NULL,        -- 0..1
  status TEXT NOT NULL,            -- 'confirmed' | 'possible'
  evidence TEXT NOT NULL,          -- JSON array of obituary ids supporting the edge
  PRIMARY KEY (person_a, person_b, type)
);
CREATE INDEX IF NOT EXISTS idx_rel_b ON relationships(person_b);

CREATE VIRTUAL TABLE IF NOT EXISTS people_fts USING fts5(
  display_name, maiden_name, nicknames, residence,
  content='people',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS people_ai AFTER INSERT ON people BEGIN
  INSERT INTO people_fts(rowid, display_name, maiden_name, nicknames, residence)
  VALUES (new.rowid, new.display_name, new.maiden_name, new.nicknames, new.residence);
END;
CREATE TRIGGER IF NOT EXISTS people_ad AFTER DELETE ON people BEGIN
  INSERT INTO people_fts(people_fts, rowid, display_name, maiden_name, nicknames, residence)
  VALUES ('delete', old.rowid, old.display_name, old.maiden_name, old.nicknames, old.residence);
END;
CREATE TRIGGER IF NOT EXISTS people_au AFTER UPDATE ON people BEGIN
  INSERT INTO people_fts(people_fts, rowid, display_name, maiden_name, nicknames, residence)
  VALUES ('delete', old.rowid, old.display_name, old.maiden_name, old.nicknames, old.residence);
  INSERT INTO people_fts(rowid, display_name, maiden_name, nicknames, residence)
  VALUES (new.rowid, new.display_name, new.maiden_name, new.nicknames, new.residence);
END;

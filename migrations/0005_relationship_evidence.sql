-- Evidence for family-tree relationships, under the Genealogical Proof
-- Standard (family/RESEARCH-PLAN.md). Every relationship gets a proof level;
-- every piece of support is one evidence row with a citation.

-- Stable relationship id: 'r_' + first 16 hex of sha256("<person_a>|<person_b>|<type>").
ALTER TABLE relationships ADD COLUMN rel_id TEXT;
-- 'proven' | 'probable' | 'possible' | 'unproven' | 'disproven'.
-- Disproven relationships are kept for the record but never displayed as links.
ALTER TABLE relationships ADD COLUMN proof_level TEXT;
-- Short written conclusion (proof argument) when a person or agent resolved
-- a conflict or upgraded/downgraded the link.
ALTER TABLE relationships ADD COLUMN proof_argument TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_rel_id ON relationships(rel_id);

CREATE TABLE IF NOT EXISTS relationship_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rel_id TEXT NOT NULL,
  -- 'obituary' (our archive) | 'vital_record' | 'census' | 'cemetery'
  -- | 'newspaper' | 'church' | 'other'
  source_type TEXT NOT NULL,
  obituary_id TEXT REFERENCES obituaries(id) ON DELETE CASCADE, -- when source_type = 'obituary'
  citation TEXT NOT NULL,          -- Evidence Explained style
  url TEXT,
  quote TEXT,                      -- the words that carry the evidence, e.g. "son John (Mary)"
  verdict TEXT NOT NULL,           -- 'supports' | 'contradicts'
  source_class TEXT,               -- 'original' | 'derivative' | 'authored'
  information TEXT,                -- 'primary' | 'secondary' | 'undetermined'
  evidence TEXT NOT NULL,          -- 'direct' | 'indirect' | 'negative'
  added_by TEXT NOT NULL,          -- 'resolver' | 'research agent' | 'judge agent'
  added_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_relev_rel ON relationship_evidence(rel_id);
CREATE INDEX IF NOT EXISTS idx_relev_obit ON relationship_evidence(obituary_id);

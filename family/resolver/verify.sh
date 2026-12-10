#!/usr/bin/env bash
# Load family/work/resolved.sql into a scratch SQLite database with the
# migrations applied (plus stub obituary rows from the export, so foreign keys
# hold) and check the graph's integrity. Never touches D1.
#   bash family/resolver/verify.sh            # scratch db in a temp dir
#   bash family/resolver/verify.sh /path/x.db # keep the db for inspection
#   bash family/resolver/verify.sh --keep     # keep it at family/work/evidence/last-verified.db;
#                                             # the previous one moves to last-verified.prev.db,
#                                             # so `diff.sh last-verified.prev.db last-verified.db`
#                                             # needs no rebuild (see RESOLVER README, "Diffing a build")
set -euo pipefail
cd "$(dirname "$0")/../.."
SQL=${RESOLVER_OUT_DIR:-family/work}/resolved.sql
EXPORT=family/resolver/data/obituaries.json
if [ "${1:-}" = "--keep" ]; then
  DB=family/work/evidence/last-verified.db
  mkdir -p "$(dirname "$DB")"
  [ -f "$DB" ] && mv -f "$DB" "${DB%.db}.prev.db"
else
  DB=${1:-"$(mktemp -d)/verify.db"}
fi
rm -f "$DB"

fail=0
check() { # name, sql returning 0 when fine
  local got
  got=$(sqlite3 "$DB" "$2")
  if [ "$got" = "0" ]; then echo "ok   $1"; else echo "FAIL $1: $got"; fail=1; fi
}

echo "== file checks"
if grep -qiE '^\s*(BEGIN|COMMIT)\b' "$SQL"; then echo "FAIL resolved.sql contains BEGIN/COMMIT"; fail=1; else echo "ok   no BEGIN/COMMIT"; fi
python3 -I - "$SQL" <<'EOF' || fail=1
import sys
text = open(sys.argv[1], encoding="utf-8").read()
stmts, cur, q = [], [], False
# Split on semicolons outside single-quoted strings.
start = 0
for i, ch in enumerate(text):
    if ch == "'":
        q = not q
    elif ch == ";" and not q:
        stmts.append(text[start:i + 1]); start = i + 1
big = max(len(s.encode()) for s in stmts)
print(f"{'ok  ' if big < 100_000 else 'FAIL'} {len(stmts)} statements, largest {big} bytes (< 100000)")
sys.exit(0 if big < 100_000 else 1)
EOF

echo "== load"
for m in migrations/*.sql; do sqlite3 "$DB" < "$m"; done
sqlite3 "$DB" <<EOF
INSERT INTO obituaries (id, source, source_id, name, funeral_home, birth_date, passing_date, funeral_date, source_created_at, first_seen_at, last_synced_at)
SELECT json_extract(value, '\$.id'), json_extract(value, '\$.source'), json_extract(value, '\$.id'),
       json_extract(value, '\$.name'), json_extract(value, '\$.funeral_home'), json_extract(value, '\$.birth_date'),
       json_extract(value, '\$.passing_date'), json_extract(value, '\$.funeral_date'), json_extract(value, '\$.source_created_at'),
       '2026-01-01', '2026-01-01'
FROM json_each(readfile('$EXPORT'));
EOF
# Twice: the file must be a full, idempotent replacement.
for i in 1 2; do (echo "PRAGMA foreign_keys = ON;"; cat "$SQL") | sqlite3 -bail "$DB"; done
sqlite3 "$DB" "SELECT 'people', count(*) FROM people UNION ALL SELECT 'person_obituaries', count(*) FROM person_obituaries UNION ALL SELECT 'relationships', count(*) FROM relationships UNION ALL SELECT 'relationship_evidence', count(*) FROM relationship_evidence UNION ALL SELECT 'obituary_extractions', count(*) FROM obituary_extractions" | sed 's/^/     /'

# Disproven relationships are kept for the record but never displayed: the
# structural checks below apply to the displayed tree (proof_level != 'disproven').
echo "== integrity"
check "foreign keys" "SELECT count(*) FROM pragma_foreign_key_check"
check "edge endpoints exist" "SELECT count(*) FROM relationships r WHERE NOT EXISTS (SELECT 1 FROM people WHERE id = r.person_a) OR NOT EXISTS (SELECT 1 FROM people WHERE id = r.person_b)"
check "no self-edges" "SELECT count(*) FROM relationships WHERE person_a = person_b"
check "symmetric edges stored a < b" "SELECT count(*) FROM relationships WHERE type IN ('spouse','sibling') AND person_a >= person_b"
check "valid types/qualifiers" "SELECT count(*) FROM relationships WHERE type NOT IN ('parent','spouse','sibling') OR (qualifier IS NOT NULL AND qualifier NOT IN ('step','half','adoptive','foster','former','partner'))"
check "status matches confidence" "SELECT count(*) FROM relationships WHERE (confidence < 0.5 AND proof_level != 'disproven') OR confidence > 1 OR (status = 'confirmed') != (confidence >= 0.85) OR status NOT IN ('confirmed','possible')"
check "evidence is a non-empty JSON array of obituaries" "SELECT count(*) FROM relationships r WHERE json_array_length(r.evidence) = 0 OR EXISTS (SELECT 1 FROM json_each(r.evidence) e WHERE NOT EXISTS (SELECT 1 FROM obituaries o WHERE o.id = e.value))"
check "nobody is both parent and child of the same person" "SELECT count(*) FROM (SELECT * FROM relationships WHERE proof_level != 'disproven') a JOIN (SELECT * FROM relationships WHERE proof_level != 'disproven') b ON a.person_a = b.person_b AND a.person_b = b.person_a AND a.type = 'parent' AND b.type = 'parent'"
check "one relationship type per pair" "SELECT count(*) FROM (SELECT min(person_a,person_b) x, max(person_a,person_b) y FROM relationships WHERE proof_level != 'disproven' GROUP BY x, y HAVING count(*) > 1)"
check "no cycles in parent edges" "WITH RECURSIVE walk(start, cur, depth) AS (
    SELECT person_a, person_b, 1 FROM relationships WHERE type = 'parent' AND proof_level != 'disproven'
    UNION
    SELECT w.start, r.person_b, w.depth + 1 FROM walk w JOIN relationships r ON r.person_a = w.cur AND r.type = 'parent' AND r.proof_level != 'disproven' WHERE w.depth < 40
  ) SELECT count(*) FROM walk WHERE start = cur"
check "at most two natural parents" "SELECT count(*) FROM (SELECT person_b FROM relationships WHERE type = 'parent' AND proof_level != 'disproven' AND (qualifier IS NULL OR qualifier = 'adoptive') GROUP BY person_b HAVING count(*) > 2)"
check "every obituary has exactly one subject person" "SELECT count(*) FROM obituaries o WHERE (SELECT count(*) FROM person_obituaries p WHERE p.obituary_id = o.id AND p.role = 'subject') != 1"
check "people.obituary_id is one of their subject notices" "SELECT count(*) FROM people p WHERE p.obituary_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM person_obituaries x WHERE x.person_id = p.id AND x.obituary_id = p.obituary_id AND x.role = 'subject')"
check "every person appears in an obituary" "SELECT count(*) FROM people p WHERE NOT EXISTS (SELECT 1 FROM person_obituaries x WHERE x.person_id = p.id)"
check "person ids look like p_ + 16 base32" "SELECT count(*) FROM people WHERE id NOT GLOB 'p_[a-z2-7][a-z2-7][a-z2-7][a-z2-7][a-z2-7][a-z2-7][a-z2-7][a-z2-7][a-z2-7][a-z2-7][a-z2-7][a-z2-7][a-z2-7][a-z2-7][a-z2-7][a-z2-7]'"
check "nicknames are JSON arrays" "SELECT count(*) FROM people WHERE nicknames IS NOT NULL AND (json_valid(nicknames) = 0 OR json_type(nicknames) != 'array')"
check "extractions are valid JSON" "SELECT count(*) FROM obituary_extractions WHERE json_valid(data) = 0 OR json_extract(data, '\$.obituary_id') != obituary_id"
check "FTS index in sync" "SELECT (SELECT count(*) FROM people) - (SELECT count(*) FROM people_fts)"

echo "== evidence and proof levels (migration 0005)"
check "rel_id set, well-formed and unique" "SELECT count(*) FROM relationships WHERE rel_id IS NULL OR rel_id NOT GLOB 'r_[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]' OR rel_id IN (SELECT rel_id FROM relationships GROUP BY rel_id HAVING count(*) > 1)"
python3 -I - "$DB" <<'PY' || fail=1
import hashlib, sqlite3, sys
db = sqlite3.connect(sys.argv[1])
bad = [r for r in db.execute("SELECT person_a, person_b, type, rel_id FROM relationships")
       if r[3] != "r_" + hashlib.sha256(f"{r[0]}|{r[1]}|{r[2]}".encode()).hexdigest()[:16]]
print(f"{'ok  ' if not bad else 'FAIL'} rel_id = 'r_' + sha256(person_a|person_b|type)[:16]{'' if not bad else f': {len(bad)} wrong, e.g. {bad[0]}'}")
sys.exit(1 if bad else 0)
PY
check "proof levels valid" "SELECT count(*) FROM relationships WHERE proof_level IS NULL OR proof_level NOT IN ('proven','probable','possible','unproven','disproven')"
check "unproven and disproven carry a written argument" "SELECT count(*) FROM relationships WHERE proof_level IN ('unproven','disproven') AND (proof_argument IS NULL OR length(proof_argument) < 40)"
check "every relationship has evidence" "SELECT count(*) FROM relationships r WHERE NOT EXISTS (SELECT 1 FROM relationship_evidence e WHERE e.rel_id = r.rel_id)"
check "evidence belongs to a relationship" "SELECT count(*) FROM relationship_evidence e WHERE NOT EXISTS (SELECT 1 FROM relationships r WHERE r.rel_id = e.rel_id)"
check "evidence enums valid" "SELECT count(*) FROM relationship_evidence WHERE source_type NOT IN ('obituary','vital_record','census','cemetery','newspaper','church','other') OR verdict NOT IN ('supports','contradicts') OR evidence NOT IN ('direct','indirect','negative') OR added_by NOT IN ('resolver','research agent','judge agent') OR (source_class IS NOT NULL AND source_class NOT IN ('original','derivative','authored')) OR (information IS NOT NULL AND information NOT IN ('primary','secondary','undetermined'))"
check "every evidence row has a citation" "SELECT count(*) FROM relationship_evidence WHERE citation IS NULL OR length(trim(citation)) < 10 OR added_at IS NULL"
check "obituary evidence names an obituary" "SELECT count(*) FROM relationship_evidence WHERE (source_type = 'obituary') != (obituary_id IS NOT NULL)"
check "resolver evidence cites our obituary page" "SELECT count(*) FROM relationship_evidence WHERE added_by = 'resolver' AND (url IS NULL OR url NOT LIKE '%/obituary/%' OR quote IS NULL OR quote = '')"
check "proven/probable rest on direct evidence or a written argument" "SELECT count(*) FROM relationships r WHERE proof_level IN ('proven','probable') AND proof_argument IS NULL AND NOT EXISTS (SELECT 1 FROM relationship_evidence e WHERE e.rel_id = r.rel_id AND e.evidence = 'direct' AND e.verdict = 'supports')"
check "proven by rule has 2+ independent direct sources or is reciprocal" "SELECT count(*) FROM relationships r WHERE proof_level = 'proven' AND proof_argument IS NULL AND (SELECT count(DISTINCT coalesce(e.obituary_id, e.citation)) FROM relationship_evidence e WHERE e.rel_id = r.rel_id AND e.evidence = 'direct' AND e.verdict = 'supports') < 2 AND NOT EXISTS (SELECT 1 FROM relationship_evidence e JOIN people p ON p.obituary_id = e.obituary_id WHERE e.rel_id = r.rel_id AND p.id IN (r.person_a, r.person_b))"
check "possible means no direct support (unless argued)" "SELECT count(*) FROM relationships r WHERE proof_level = 'possible' AND proof_argument IS NULL AND EXISTS (SELECT 1 FROM relationship_evidence e WHERE e.rel_id = r.rel_id AND e.evidence = 'direct' AND e.verdict = 'supports')"
echo "     proof levels: $(sqlite3 "$DB" "SELECT group_concat(proof_level || ' ' || n, ', ') FROM (SELECT proof_level, count(*) n FROM relationships GROUP BY proof_level ORDER BY n DESC)")"
echo "     FTS sample: $(sqlite3 "$DB" "SELECT count(*) FROM people_fts WHERE people_fts MATCH 'macdonald*'") people match 'macdonald*'"
echo "db: $DB"
exit $fail

#!/usr/bin/env bash
# Load the fictional family-tree fixture into the LOCAL D1 that `alchemy dev`
# emulates (never production). alchemy keeps each local D1 database as a
# Durable Object SQLite file under .alchemy/local/d1/; this finds the one with
# the family-tree tables and runs seed.sql against it. Re-running replaces the
# fixture rows (ids p_fx_* / fixture-*) and leaves everything else alone.
set -euo pipefail
cd "$(dirname "$0")/../.."
dir=.alchemy/local/d1/cloudflare-runtime-D1DatabaseObject
db=""
for f in $(ls -t "$dir"/*.sqlite); do  # newest first: alchemy dev may leave stale files
  [ "$(basename "$f")" = metadata.sqlite ] && continue
  if sqlite3 "$f" "SELECT 1 FROM sqlite_schema WHERE name = 'people'" | grep -q 1; then
    db="$f"
    break
  fi
done
if [ -z "$db" ]; then
  echo "No local D1 with a 'people' table under $dir — run 'bun run dev' first (migrations apply on start)." >&2
  exit 1
fi
sqlite3 "$db" < family/fixtures/seed.sql
sqlite3 "$db" < family/fixtures/evidence.sql
sqlite3 "$db" < family/fixtures/big.sql  # a large family: make_big.py
echo "Loaded fixture into $db: $(sqlite3 "$db" "SELECT count(*) FROM people WHERE id LIKE 'p_fx_%'") people, $(sqlite3 "$db" "SELECT count(*) FROM relationships WHERE person_a LIKE 'p_fx_%'") relationships, $(sqlite3 "$db" "SELECT count(*) FROM relationship_evidence WHERE obituary_id LIKE 'fixture-%' OR citation LIKE '%(fixture%'") evidence rows."

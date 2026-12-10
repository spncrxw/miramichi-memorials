#!/usr/bin/env bash
# Local development only: apply migrations/0004 to the LOCAL D1 that
# `alchemy dev` emulates (never production), add the fictional notices in
# seed.sql, run the normalizer on burials.json and load the result.
# Run family/fixtures/load.sh first (it adds the family-tree fixture, and its
# re-run deletes every fixture-* obituary, so run this again after it).
#
#   bash family/cemetery/fixtures/load.sh            # fixtures
#   bash family/cemetery/fixtures/load.sh --full     # family/work/cemeteries.sql as is
#     (only burials whose obituary exists locally will show)
set -euo pipefail
cd "$(dirname "$0")/../../.."
dir=.alchemy/local/d1/cloudflare-runtime-D1DatabaseObject
db=""
for f in "$dir"/*.sqlite; do
  [ "$(basename "$f")" = metadata.sqlite ] && continue
  if sqlite3 "$f" "SELECT 1 FROM sqlite_schema WHERE name = 'obituaries'" | grep -q 1; then
    db="$f"
    break
  fi
done
if [ -z "$db" ]; then
  echo "No local D1 with an 'obituaries' table under $dir — run 'bun run dev' first." >&2
  exit 1
fi
# Idempotent (CREATE ... IF NOT EXISTS); alchemy records it on its next start.
sqlite3 "$db" < migrations/0004_cemeteries.sql
if [ "${1:-}" = "--full" ]; then
  sqlite3 "$db" < family/work/cemeteries.sql
else
  sqlite3 "$db" < family/cemetery/fixtures/seed.sql
  tmp=$(mktemp -d)
  sqlite3 "$db" "SELECT json_group_array(id) FROM obituaries" > "$tmp/ids.json"
  bun family/cemetery/index.ts --in family/cemetery/fixtures/burials.json \
    --obituaries "$tmp/ids.json" --out "$tmp/cemeteries.sql" --report "$tmp/report.md"
  sqlite3 "$db" < "$tmp/cemeteries.sql"
  rm -rf "$tmp"
fi
echo "Loaded into $db: $(sqlite3 "$db" "SELECT count(*) FROM cemeteries") cemeteries, $(sqlite3 "$db" "SELECT count(*) FROM burials") burials."

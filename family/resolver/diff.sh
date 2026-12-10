#!/usr/bin/env bash
# Compare two verified resolver builds (SQLite files made by verify.sh).
#   bash family/resolver/diff.sh <before.db> <after.db>
# Per table: rows added / removed, ignoring volatile columns (id, added_at,
# updated_at). Then proof_level transitions by rel_id (counts + up to 20
# examples with names) and totals. Read-only; exit 0 always (it reports, the
# caller decides). Exit 2 on bad arguments.
set -euo pipefail
[ $# -eq 2 ] && [ -f "$1" ] && [ -f "$2" ] || { echo "usage: diff.sh <before.db> <after.db>" >&2; exit 2; }
python3 -I - "$1" "$2" <<'PY'
import sqlite3, sys
VOLATILE = {"id", "added_at", "updated_at"}
con = sqlite3.connect(":memory:", uri=True)
con.execute(f"ATTACH DATABASE 'file:{sys.argv[1]}?mode=ro' AS b")
con.execute(f"ATTACH DATABASE 'file:{sys.argv[2]}?mode=ro' AS a")

def tables(s):
    return [r[0] for r in con.execute(
        f"SELECT name FROM {s}.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' "
        "AND name NOT LIKE '%\\_fts%' ESCAPE '\\' AND name NOT LIKE 'd1\\_%' ESCAPE '\\' AND name != '_cf_KV' ORDER BY name")]
def cols(s, t):
    return [r[1] for r in con.execute(f"PRAGMA {s}.table_info('{t}')")]

tb, ta = tables("b"), tables("a")
print(f"before: {sys.argv[1]}\nafter:  {sys.argv[2]}\n")
print(f"{'table':28} {'before':>8} {'after':>8} {'added':>7} {'removed':>8}")
tot_add = tot_rem = 0
for t in sorted(set(tb) | set(ta)):
    if t not in tb or t not in ta:
        print(f"{t:28} only in {'after' if t in ta else 'before'}"); continue
    cb, ca = cols("b", t), cols("a", t)
    common = [c for c in cb if c in ca and c.lower() not in VOLATILE]
    if not common:
        continue
    sel = ", ".join(f'"{c}"' for c in common)
    nb = con.execute(f'SELECT count(*) FROM b."{t}"').fetchone()[0]
    na = con.execute(f'SELECT count(*) FROM a."{t}"').fetchone()[0]
    added = con.execute(f'SELECT count(*) FROM (SELECT {sel} FROM a."{t}" EXCEPT SELECT {sel} FROM b."{t}")').fetchone()[0]
    removed = con.execute(f'SELECT count(*) FROM (SELECT {sel} FROM b."{t}" EXCEPT SELECT {sel} FROM a."{t}")').fetchone()[0]
    note = "" if cb == ca else "  (column sets differ; compared common columns)"
    print(f"{t:28} {nb:8} {na:8} {added:7} {removed:8}{note}")
    tot_add += added; tot_rem += removed

if "relationships" in tb and "relationships" in ta:
    name = lambda s, pid: f"(SELECT display_name FROM {s}.people WHERE id = {pid})"
    rows = con.execute(f"""
      SELECT b.rel_id, b.proof_level, a.proof_level, b.type,
             {name('a','a.person_a')}, {name('a','a.person_b')}
      FROM b.relationships b JOIN a.relationships a USING (rel_id)
      WHERE b.proof_level IS NOT a.proof_level ORDER BY b.rel_id""").fetchall()
    print(f"\nproof_level transitions (by rel_id): {len(rows)}")
    counts = {}
    for r in rows:
        counts[(r[1], r[2])] = counts.get((r[1], r[2]), 0) + 1
    for (x, y), n in sorted(counts.items(), key=lambda kv: -kv[1]):
        print(f"  {x} -> {y}: {n}")
    for r in rows[:20]:
        print(f"  {r[0]}  {r[1]} -> {r[2]}  {r[3]}: {r[4]} / {r[5]}")
    if len(rows) > 20:
        print(f"  ... and {len(rows) - 20} more")
    new = con.execute("SELECT count(*) FROM a.relationships WHERE rel_id NOT IN (SELECT rel_id FROM b.relationships)").fetchone()[0]
    gone = con.execute("SELECT count(*) FROM b.relationships WHERE rel_id NOT IN (SELECT rel_id FROM a.relationships)").fetchone()[0]
    rc = [r[1] for r in con.execute("PRAGMA b.table_info('relationships')")]
    rcols = [c for c in rc if c in cols("a", "relationships") and c.lower() not in VOLATILE]
    cmp_ = " OR ".join(f'b."{c}" IS NOT a."{c}"' for c in rcols)
    changed = con.execute(f"SELECT count(*) FROM b.relationships b JOIN a.relationships a USING (rel_id) WHERE {cmp_}").fetchone()[0]
    print(f"  relationships new in after: {new}, gone from after: {gone}, changed in place (same rel_id): {changed}")
print(f"\ntotals: {tot_add} rows added, {tot_rem} rows removed (volatile columns ignored)")
print("NO CHANGES" if tot_add == 0 and tot_rem == 0 else "CHANGED")
PY

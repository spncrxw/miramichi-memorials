"""Build external-research work units (family/RESEARCH-AGENT.md) from the
local tree database (family/work/tree.db: migrations + resolved.sql).

Tiers (deceased subjects only):
  T1 people with 3+ current spouses, T2 subjects whose parent or spouse links
  are only 'possible', T3 subjects born before 1925.
Tiers are interleaved so each shard mixes them. 5 units per shard.

usage: python3 -I family/research_units.py family/work/tree.db family/work/research/queue
"""
import hashlib
import json
import os
import sqlite3
import sys

db_path, queue = sys.argv[1:3]
db = sqlite3.connect(db_path)
db.row_factory = sqlite3.Row
os.makedirs(queue, exist_ok=True)


def rel_id(a: str, b: str, t: str) -> str:
    return "r_" + hashlib.sha256(f"{a}|{b}|{t}".encode()).hexdigest()[:16]


SUBJ = "SELECT id FROM people WHERE obituary_id IS NOT NULL"
t1 = [r[0] for r in db.execute(f"""
  SELECT p FROM (SELECT person_a p FROM relationships WHERE type='spouse' AND qualifier IS NULL
                 UNION ALL SELECT person_b FROM relationships WHERE type='spouse' AND qualifier IS NULL)
  WHERE p IN ({SUBJ}) GROUP BY p HAVING count(*) >= 3 ORDER BY p""")]
t2 = [r[0] for r in db.execute(f"""
  SELECT DISTINCT s.id FROM people s JOIN relationships r
    ON (r.person_b = s.id AND r.type = 'parent') OR ((r.person_a = s.id OR r.person_b = s.id) AND r.type = 'spouse')
  WHERE s.obituary_id IS NOT NULL AND r.status = 'possible' ORDER BY s.id""")]
t3 = [r[0] for r in db.execute(f"SELECT id FROM people WHERE obituary_id IS NOT NULL AND birth_date < '1925' ORDER BY id")]

order, seen = [], set()
for i in range(max(len(t1), len(t2), len(t3))):
    for tier in (t1, t2, t3):
        if i < len(tier) and tier[i] not in seen:
            seen.add(tier[i])
            order.append(tier[i])

PCOLS = "id, display_name, given_names, surname, maiden_name, sex, birth_date, birth_place, death_date, death_place, residence, obituary_id"


def person(pid):
    return dict(db.execute(f"SELECT {PCOLS} FROM people WHERE id = ?", (pid,)).fetchone())


units = []
for n, pid in enumerate(order, 1):
    p = person(pid)
    text = db.execute("SELECT body_text FROM obituaries WHERE id = ?", (p["obituary_id"],)).fetchone()[0]
    rels = []
    for r in db.execute("SELECT * FROM relationships WHERE person_a = ? OR person_b = ?", (pid, pid)):
        other_id = r["person_b"] if r["person_a"] == pid else r["person_a"]
        if r["type"] == "parent":
            direction = "child_of_subject" if r["person_a"] == pid else "parent_of_subject"
        else:
            direction = r["type"]
        o = person(other_id)
        rels.append({
            "rel_id": rel_id(r["person_a"], r["person_b"], r["type"]),
            "type": r["type"], "qualifier": r["qualifier"], "status": r["status"],
            "confidence": r["confidence"], "direction": direction,
            "other": {k: o[k] for k in ("id", "display_name", "maiden_name", "birth_date", "death_date", "residence")},
            "evidence_obituaries": json.loads(r["evidence"]),
        })
    units.append({"unit_id": f"u{n:04d}", "person": p, "obituary_text": text, "relationships": rels})

for i in range(0, len(units), 5):
    with open(os.path.join(queue, f"r{i // 5 + 1:03d}.jsonl"), "w") as f:
        for u in units[i:i + 5]:
            f.write(json.dumps(u, ensure_ascii=False) + "\n")
print(f"T1 {len(t1)}, T2 {len(t2)}, T3 {len(t3)} -> {len(units)} units in {(len(units) + 4) // 5} shards")

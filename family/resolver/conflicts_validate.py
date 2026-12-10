"""Validate one conflict-judging output against its claimed queue shard
(family/CONFLICTS.md). Prints OK or every error.

usage: python3 -I family/resolver/conflicts_validate.py <claimed/cNNNN.jsonl> <out/cNNNN.json>
"""
import json
import re
import sys

inp_path, out_path = sys.argv[1:3]
errors = []
items = []
for n, line in enumerate(open(inp_path), 1):
    if line.strip():
        try:
            items.append(json.loads(line))
        except ValueError:
            print(f"ERROR: input line {n} is not JSON")
            sys.exit(1)

try:
    out = json.load(open(out_path))
except (OSError, ValueError) as e:
    print(f"ERROR: cannot read {out_path} as JSON: {e}")
    sys.exit(1)
if not isinstance(out, list):
    print("ERROR: output must be a JSON array")
    sys.exit(1)

ids = [i["id"] for i in items]
got = [o.get("id") if isinstance(o, dict) else None for o in out]
if got != ids:
    missing = [i for i in ids if i not in got]
    extra = [g for g in got if g not in ids]
    errors.append(f"ids must match the input in order; missing {missing[:10]}, extra {extra[:10]}")

LEVELS = {"proven", "probable", "possible", "unproven", "disproven"}
norm = lambda s: re.sub(r"\s+", " ", s or "").strip().lower()

for item, o in zip(items, out):
    if not isinstance(o, dict):
        errors.append("array item is not an object")
        continue
    w = o.get("id", "?")
    for k in o.keys() - {"id", "conclusions", "evidence"}:
        errors.append(f"{w}: unexpected key '{k}'")
    rels = {r["rel_id"]: r for r in item["relationships"]}
    people = {p["id"] for p in item["people"]}
    notices = {n["obituary_id"]: norm(n.get("text")) for n in item["notices"]}
    concl = o.get("conclusions")
    if not isinstance(concl, list):
        errors.append(f"{w}: conclusions must be an array")
        concl = []
    seen = []
    for i, c in enumerate(concl):
        at = f"{w}.conclusions[{i}]"
        if not isinstance(c, dict):
            errors.append(f"{at}: not an object")
            continue
        for k in c.keys() - {"rel_id", "proof_level", "argument", "duplicate_of"}:
            errors.append(f"{at}: unexpected key '{k}'")
        rid = c.get("rel_id")
        if rid not in rels:
            errors.append(f"{at}.rel_id {rid!r} is not one of this item's relationships")
        seen.append(rid)
        if c.get("proof_level") not in LEVELS:
            errors.append(f"{at}.proof_level {c.get('proof_level')!r} not in {sorted(LEVELS)}")
        a = c.get("argument")
        if not isinstance(a, str) or not 60 <= len(a.strip()) <= 1500:
            errors.append(f"{at}.argument: 60-1500 characters")
        d = c.get("duplicate_of")
        if d is not None:
            if d not in people:
                errors.append(f"{at}.duplicate_of {d!r} is not one of this item's people")
            elif rid in rels and d in (rels[rid]["person_a"], rels[rid]["person_b"]):
                errors.append(f"{at}.duplicate_of must be another record, not an end of this relationship")
            if c.get("proof_level") != "disproven":
                errors.append(f"{at}: a duplicate record's link takes proof_level 'disproven'")
    if sorted(x for x in seen if x) != sorted(rels):
        missing = sorted(set(rels) - set(seen))
        dup = sorted({x for x in seen if seen.count(x) > 1})
        errors.append(f"{w}: one conclusion per relationship; missing {missing}, repeated {dup}")
    ev = o.get("evidence", [])
    if not isinstance(ev, list):
        errors.append(f"{w}: evidence must be an array")
        ev = []
    for i, e in enumerate(ev):
        at = f"{w}.evidence[{i}]"
        if not isinstance(e, dict):
            errors.append(f"{at}: not an object")
            continue
        for k in e.keys() - {"rel_id", "obituary_id", "quote", "verdict", "evidence"}:
            errors.append(f"{at}: unexpected key '{k}'")
        if e.get("rel_id") not in rels:
            errors.append(f"{at}.rel_id {e.get('rel_id')!r} is not one of this item's relationships")
        if e.get("obituary_id") not in notices:
            errors.append(f"{at}.obituary_id {e.get('obituary_id')!r} is not one of this item's notices")
        elif not norm(e.get("quote")) or norm(e.get("quote")) not in notices[e["obituary_id"]]:
            errors.append(f"{at}.quote must be copied exactly from that notice's text")
        if e.get("verdict") not in ("supports", "contradicts"):
            errors.append(f"{at}.verdict must be supports or contradicts")
        if e.get("evidence") not in ("direct", "indirect", "negative"):
            errors.append(f"{at}.evidence must be direct, indirect or negative")

if errors:
    print(f"{len(errors)} ERRORS")
    for e in errors[:200]:
        print(" -", e)
    sys.exit(1)
levels = {}
for o in out:
    for c in o["conclusions"]:
        levels[c["proof_level"]] = levels.get(c["proof_level"], 0) + 1
print(f"OK {len(out)} items, {sum(levels.values())} conclusions: " + ", ".join(f"{v} {k}" for k, v in sorted(levels.items())))

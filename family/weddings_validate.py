"""Validate a wedding-judging output shard (family/WEDDINGS-JUDGING.md) against
its input shard. Prints OK or every error.

usage: python3 -I family/weddings_validate.py <input.jsonl> <output.json>
"""
import json
import sys

if len(sys.argv) != 3:
    print(__doc__)
    sys.exit(2)
inp, outp = sys.argv[1:3]
items = [json.loads(line) for line in open(inp) if line.strip()]
try:
    out = json.load(open(outp))
except (OSError, ValueError) as e:
    print(f"ERROR: cannot read {outp} as JSON: {e}")
    sys.exit(1)
if not isinstance(out, list):
    print("ERROR: output must be a JSON array")
    sys.exit(1)

E = []
ids = [i["id"] for i in items]
got = [o.get("id") if isinstance(o, dict) else None for o in out]
if got != ids:
    E.append(f"ids must match the input in order; missing {[i for i in ids if i not in got][:10]}, "
             f"extra {[g for g in got if g not in ids][:10]}")
records = {i["id"]: {c["record_id"] for c in i["candidates"]} | {d for c in i["candidates"] for d in c.get("duplicate_record_ids", [])}
           for i in items}
for o in out:
    if not isinstance(o, dict):
        E.append("array item is not an object")
        continue
    w = o.get("id", "?")
    for k in o:
        if k not in ("id", "decision", "record_id", "confidence", "reason"):
            E.append(f"{w}: unexpected key '{k}'")
    for k in ("decision", "record_id", "confidence", "reason"):
        if k not in o:
            E.append(f"{w}: missing '{k}'")
    d = o.get("decision")
    if d not in ("match", "conflict", "no_match", "unsure"):
        E.append(f"{w}.decision: {d!r} not one of match, conflict, no_match, unsure")
    rid = o.get("record_id")
    if d in ("match", "conflict"):
        if rid not in records.get(w, set()):
            E.append(f"{w}.record_id: {rid!r} is not one of this couple's candidate records")
    elif rid is not None:
        E.append(f"{w}.record_id: must be null for {d}")
    c = o.get("confidence")
    if not isinstance(c, (int, float)) or isinstance(c, bool) or not 0 <= c <= 1:
        E.append(f"{w}.confidence: {c!r} is not a number from 0 to 1")
    if not isinstance(o.get("reason"), str) or len(o.get("reason", "").strip()) < 10:
        E.append(f"{w}.reason: write one or two sentences naming the facts used")

if E:
    print(f"{len(E)} ERRORS")
    for e in E[:200]:
        print(" -", e)
    sys.exit(1)
n = {k: sum(1 for o in out if o["decision"] == k) for k in ("match", "conflict", "no_match", "unsure")}
print(f"OK {len(out)} couples: " + ", ".join(f"{v} {k}" for k, v in n.items()))

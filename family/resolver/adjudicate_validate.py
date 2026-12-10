"""Validate one adjudication output against its claimed queue shard.
Prints OK or every error.

usage: python3 -I family/resolver/adjudicate_validate.py <claimed/aNNNN.jsonl> <out/aNNNN.json>

Output: a JSON array with one object per input line, same order:
  {"id": "m_...", "decision": "same" | "different" | "unsure",
   "confidence": 0.0-1.0, "reason": "one or two sentences"}
"""
import json
import sys

inp_path, out_path = sys.argv[1:3]
errors = []

ids = []
for n, line in enumerate(open(inp_path), 1):
    if line.strip():
        try:
            ids.append(json.loads(line)["id"])
        except (ValueError, KeyError):
            print(f"ERROR: input line {n} is not a queue item")
            sys.exit(1)

try:
    out = json.load(open(out_path))
except (OSError, ValueError) as e:
    print(f"ERROR: cannot read {out_path} as JSON: {e}")
    sys.exit(1)
if not isinstance(out, list):
    print("ERROR: output must be a JSON array")
    sys.exit(1)

got = [o.get("id") if isinstance(o, dict) else None for o in out]
if got != ids:
    missing = [i for i in ids if i not in got]
    extra = [g for g in got if g not in ids]
    errors.append(f"ids must match the input in order; missing {missing[:10]}, extra {extra[:10]}")

KEYS = {"id", "decision", "confidence", "reason"}
for o in out:
    if not isinstance(o, dict):
        errors.append("array item is not an object")
        continue
    where = o.get("id", "?")
    for k in KEYS - o.keys():
        errors.append(f"{where}: missing '{k}'")
    for k in o.keys() - KEYS:
        errors.append(f"{where}: unexpected key '{k}'")
    if o.get("decision") not in ("same", "different", "unsure"):
        errors.append(f"{where}.decision: {o.get('decision')!r} is not same/different/unsure")
    c = o.get("confidence")
    if isinstance(c, bool) or not isinstance(c, (int, float)) or not 0 <= c <= 1:
        errors.append(f"{where}.confidence: {c!r} is not a number from 0 to 1")
    r = o.get("reason")
    if not isinstance(r, str) or not r.strip():
        errors.append(f"{where}.reason: must be a non-empty string")
    elif len(r) > 600:
        errors.append(f"{where}.reason: keep it under 600 characters")

if errors:
    print(f"{len(errors)} ERRORS")
    for e in errors[:200]:
        print(" -", e)
    sys.exit(1)
counts = {d: sum(1 for o in out if o["decision"] == d) for d in ("same", "different", "unsure")}
print(f"OK {len(out)} decisions: {counts['same']} same, {counts['different']} different, {counts['unsure']} unsure")

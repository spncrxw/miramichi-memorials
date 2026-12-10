"""Validate a burial output shard against its input shard (family/BURIAL.md).

usage: python3 -I family/burial_validate.py <input.jsonl> <output.json>
"""
import json
import sys

STATUS = {"interred", "later", "cremated", "scattered", "columbarium", "unknown"}
KEYS = {"obituary_id", "status", "cemetery", "community", "detail"}

inp, outp = sys.argv[1:3]
ids = [json.loads(l)["obituary_id"] for l in open(inp) if l.strip()]
try:
    out = json.load(open(outp))
except (OSError, ValueError) as e:
    print(f"ERROR: cannot read {outp} as JSON: {e}")
    sys.exit(1)
errors = []
if not isinstance(out, list):
    print("ERROR: output must be a JSON array")
    sys.exit(1)
got = [o.get("obituary_id") if isinstance(o, dict) else None for o in out]
if got != ids:
    errors.append(f"obituary_ids must match input order; missing {[i for i in ids if i not in got][:10]}, extra {[g for g in got if g not in ids][:10]}")
for o in out:
    if not isinstance(o, dict):
        errors.append("item is not an object")
        continue
    oid = o.get("obituary_id", "?")
    if set(o) != KEYS:
        errors.append(f"{oid}: keys must be exactly {sorted(KEYS)}, got {sorted(o)}")
    if o.get("status") not in STATUS:
        errors.append(f"{oid}: status {o.get('status')!r} not in {sorted(STATUS)}")
    for k in ("cemetery", "community", "detail"):
        if k in o and o[k] is not None and not (isinstance(o[k], str) and o[k].strip()):
            errors.append(f"{oid}.{k}: must be a non-empty string or null")
if errors:
    print(f"{len(errors)} ERRORS")
    for e in errors[:100]:
        print(" -", e)
    sys.exit(1)
print(f"OK {len(out)} obituaries, {sum(1 for o in out if o.get('cemetery'))} with a cemetery")

"""Validate one extraction output shard against its input shard and
family/extraction.schema.json (schema_version 1). Prints OK or every error.

usage: python3 -I family/validate.py <input.jsonl> <output.json>
"""
import json
import re
import sys

inp_path, out_path = sys.argv[1:3]
schema = json.load(open(__file__.rsplit("/", 1)[0] + "/extraction.schema.json"))
SUBJ = schema["properties"]["subject"]
REL = schema["properties"]["relatives"]["items"]
DATE = re.compile(r"^\d{4}(-\d{2}(-\d{2})?)?$")
errors: list[str] = []


def check_obj(obj, spec, where):
    if not isinstance(obj, dict):
        errors.append(f"{where}: not an object")
        return
    req, props = spec["required"], spec["properties"]
    for k in req:
        if k not in obj:
            errors.append(f"{where}: missing '{k}'")
    for k, v in obj.items():
        if k not in props:
            errors.append(f"{where}: unexpected key '{k}'")
            continue
        p = props[k]
        if "enum" in p:
            if v not in p["enum"]:
                errors.append(f"{where}.{k}: {v!r} not one of {p['enum']}")
            continue
        types = p.get("type")
        types = types if isinstance(types, list) else [types]
        ok = any(
            (t == "string" and isinstance(v, str))
            or (t == "null" and v is None)
            or (t == "integer" and isinstance(v, int) and not isinstance(v, bool))
            or (t == "boolean" and isinstance(v, bool))
            or (t == "array" and isinstance(v, list) and all(isinstance(i, str) for i in v))
            for t in types
        )
        if not ok:
            errors.append(f"{where}.{k}: {v!r} is not {types}")
        if k.endswith("_date") and isinstance(v, str) and not DATE.match(v):
            errors.append(f"{where}.{k}: {v!r} is not YYYY, YYYY-MM or YYYY-MM-DD")


ids = [json.loads(line)["obituary_id"] for line in open(inp_path) if line.strip()]
try:
    out = json.load(open(out_path))
except (OSError, ValueError) as e:
    print(f"ERROR: cannot read {out_path} as JSON: {e}")
    sys.exit(1)
if not isinstance(out, list):
    print("ERROR: output must be a JSON array")
    sys.exit(1)

got = [o.get("obituary_id") if isinstance(o, dict) else None for o in out]
if got != ids:
    missing = [i for i in ids if i not in got]
    extra = [g for g in got if g not in ids]
    errors.append(f"obituary_ids must match the input in order; missing {missing[:10]}, extra {extra[:10]}")

for o in out:
    if not isinstance(o, dict):
        errors.append("array item is not an object")
        continue
    oid = o.get("obituary_id", "?")
    for k in o:
        if k not in ("obituary_id", "subject", "relatives"):
            errors.append(f"{oid}: unexpected key '{k}'")
    check_obj(o.get("subject"), SUBJ, f"{oid}.subject")
    rels = o.get("relatives")
    if not isinstance(rels, list):
        errors.append(f"{oid}.relatives: not an array")
        continue
    refs = [r.get("ref") for r in rels if isinstance(r, dict)]
    if len(set(refs)) != len(refs):
        errors.append(f"{oid}: duplicate refs")
    for r in rels:
        where = f"{oid}.{r.get('ref', '?') if isinstance(r, dict) else '?'}"
        check_obj(r, REL, where)
        if not isinstance(r, dict):
            continue
        if isinstance(r.get("ref"), str) and not re.match(r"^r[0-9]+$", r["ref"]):
            errors.append(f"{where}: ref must look like r1, r2, ...")
        for link in ("spouse_ref", "via_ref"):
            v = r.get(link)
            if v is not None and v not in refs:
                errors.append(f"{where}.{link}: {v!r} is not a ref in this obituary")
            if v is not None and v == r.get("ref"):
                errors.append(f"{where}.{link}: points at itself")

if errors:
    print(f"{len(errors)} ERRORS")
    for e in errors[:200]:
        print(" -", e)
    sys.exit(1)
print(f"OK {len(out)} obituaries, {sum(len(o['relatives']) for o in out)} relatives")

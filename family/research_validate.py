"""Validate an external-research output shard (family/RESEARCH-AGENT.md).

usage: python3 -I family/research_validate.py <input.jsonl> <output.json>
"""
import json
import sys

inp, outp = sys.argv[1:3]
units = [json.loads(l) for l in open(inp) if l.strip()]
try:
    out = json.load(open(outp))
except (OSError, ValueError) as e:
    print(f"ERROR: cannot read {outp} as JSON: {e}")
    sys.exit(1)
E = []
ENUMS = {
    "result": {"found", "not_found", "blocked"},
    "fact": {"spouse", "parent", "sibling", "birth", "death", "marriage", "maiden_name", "other"},
    "verdict": {"supports", "contradicts", "new"},
    "source_class": {"original", "derivative", "authored"},
    "information": {"primary", "secondary", "undetermined"},
    "evidence": {"direct", "indirect", "negative"},
    "proof_level": {"proven", "probable", "possible", "unproven", "disproven"},
}


def need(obj, keys, where):
    if not isinstance(obj, dict):
        E.append(f"{where}: not an object")
        return False
    for k in keys:
        if k not in obj:
            E.append(f"{where}: missing '{k}'")
    for k, allowed in ENUMS.items():
        if k in obj and obj[k] not in allowed:
            E.append(f"{where}.{k}: {obj[k]!r} not in {sorted(allowed)}")
    return True


if not isinstance(out, list) or [o.get("unit_id") for o in out if isinstance(o, dict)] != [u["unit_id"] for u in units]:
    E.append("output must be an array with one object per input unit, same unit_id order")
else:
    for u, o in zip(units, out):
        w = o.get("unit_id")
        rels = {r["rel_id"] for r in u.get("relationships", [])}
        need(o, ["unit_id", "person_id", "searches", "findings", "conclusions"], w)
        if o.get("person_id") != u["person"]["id"]:
            E.append(f"{w}: person_id must be {u['person']['id']}")
        if not o.get("searches"):
            E.append(f"{w}: log at least one search (negative results count)")
        for i, s in enumerate(o.get("searches", [])):
            need(s, ["source", "query", "url", "result", "note"], f"{w}.searches[{i}]")
        for i, f in enumerate(o.get("findings", [])):
            if need(f, ["rel_id", "fact", "verdict", "summary", "citation", "url", "source_class", "information", "evidence"], f"{w}.findings[{i}]"):
                if f.get("rel_id") is not None and f["rel_id"] not in rels:
                    E.append(f"{w}.findings[{i}].rel_id {f['rel_id']!r} is not one of this unit's relationships")
                if not str(f.get("citation") or "").strip():
                    E.append(f"{w}.findings[{i}]: citation required")
        for i, c in enumerate(o.get("conclusions", [])):
            if need(c, ["rel_id", "proof_level", "argument"], f"{w}.conclusions[{i}]"):
                if c.get("rel_id") not in rels:
                    E.append(f"{w}.conclusions[{i}].rel_id {c.get('rel_id')!r} is not one of this unit's relationships")
if E:
    print(f"{len(E)} ERRORS")
    for e in E[:100]:
        print(" -", e)
    sys.exit(1)
print(f"OK {len(out)} units, {sum(len(o['findings']) for o in out)} findings, {sum(len(o['conclusions']) for o in out)} conclusions")

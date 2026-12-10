"""Warm the NBGS cache for the research units' surnames, highest-value table
first (weddings, headstones, births, obituaries). Uses family/nbgs.py, so the
same machine-wide rate limit applies.

usage: python3 -I family/nbgs_warm.py <tokens.txt> [tables,comma,separated]
"""
import json, subprocess, sys
toks = [t.strip() for t in open(sys.argv[1]) if t.strip()]
for table in (sys.argv[2].split(",") if len(sys.argv) > 2 else ["weddings", "headstones", "births", "obituaries"]):
    for i, t in enumerate(toks, 1):
        out = subprocess.run([sys.executable, "-I", "family/nbgs.py", table, t], capture_output=True, text=True).stdout
        try:
            d = json.loads(out)
        except ValueError:
            d = {"error": out[:200]}
        if "error" in d:
            print(f"{table} {t}: {d['error']}", flush=True)
            if "blocked" in d["error"]:
                sys.exit(1)
        if i % 50 == 0:
            print(f"{table}: {i}/{len(toks)}", flush=True)
print("DONE", flush=True)

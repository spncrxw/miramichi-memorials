"""Claim the next adjudication shard: atomically move it from
family/work/adjudicate/queue/ to family/work/adjudicate/claimed/ and print its
path (or NONE when the queue is empty).

usage: python3 -I family/resolver/adjudicate_claim.py <agent-name>
"""
import os
import sys
from datetime import datetime, timezone

here = os.path.dirname(os.path.abspath(__file__))
adj = os.path.join(os.path.dirname(here), "work", "adjudicate")
queue = os.path.join(adj, "queue")
claimed = os.path.join(adj, "claimed")
agent = sys.argv[1] if len(sys.argv) > 1 else "unknown"
os.makedirs(claimed, exist_ok=True)
os.makedirs(queue, exist_ok=True)

for name in sorted(os.listdir(queue)):
    if not name.endswith(".jsonl"):
        continue
    src, dst = os.path.join(queue, name), os.path.join(claimed, name)
    try:
        os.rename(src, dst)  # atomic on one filesystem: only one claimer wins
    except FileNotFoundError:
        continue
    with open(os.path.join(adj, "claims.log"), "a") as log:
        log.write(f"{datetime.now(timezone.utc).isoformat()} {agent} {name}\n")
    print(dst)
    break
else:
    print("NONE")

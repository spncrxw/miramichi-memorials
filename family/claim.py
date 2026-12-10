"""Claim the next extraction shard: atomically move it from family/work/queue/
to family/work/claimed/ and print its path (or NONE when the queue is empty).

usage: python3 -I family/claim.py <agent-name> [job]   (job: omit for family extraction, "burial" for burial)
"""
import os
import sys
from datetime import datetime, timezone

here = os.path.dirname(os.path.abspath(__file__))
agent = sys.argv[1] if len(sys.argv) > 1 else "unknown"
job = sys.argv[2] if len(sys.argv) > 2 else ""
root = os.path.join(here, "work", job) if job else os.path.join(here, "work")
queue = os.path.join(root, "queue")
claimed = os.path.join(root, "claimed")
os.makedirs(claimed, exist_ok=True)

for name in sorted(os.listdir(queue)):
    if not name.endswith(".jsonl"):
        continue
    src, dst = os.path.join(queue, name), os.path.join(claimed, name)
    try:
        os.rename(src, dst)  # atomic on one filesystem: only one claimer wins
    except FileNotFoundError:
        continue
    with open(os.path.join(root, "claims.log"), "a") as log:
        log.write(f"{datetime.now(timezone.utc).isoformat()} {agent} {name}\n")
    print(dst)
    break
else:
    print("NONE")

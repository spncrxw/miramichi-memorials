from __future__ import annotations
"""Run the extraction queue with a pool of short-lived herdr agents.

Keeps CONCURRENCY Claude Code agents (Sonnet) working on family/work/queue,
each doing SHARDS_PER_AGENT shards in a fresh session (small context), then
replaces it. When the queue drains, shards that were claimed but have no
valid output are requeued, up to MAX_ROUNDS times.

usage: python3 -I family/supervise.py [concurrency] [shards_per_agent]
Run it in an hc terminal: hc run --bg --name extract-supervisor -- python3 -I family/supervise.py
"""
import json
import os
import subprocess
import sys
import time
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
JOB = os.environ.get("FAMILY_JOB", "")  # "" = family extraction, "burial" = burial pass
WORK = os.path.join(HERE, "work", JOB) if JOB else os.path.join(HERE, "work")
SPEC = {"burial": "family/BURIAL.md", "adjudicate": "family/ADJUDICATION.md", "research": "family/RESEARCH-AGENT.md", "nbgs/wedding_ambiguous": "family/WEDDINGS-JUDGING.md", "conflicts": "family/CONFLICTS.md"}.get(JOB, "family/EXTRACTION.md")
# Validator path relative to family/.
VALIDATOR = {"burial": "burial_validate.py", "adjudicate": "resolver/adjudicate_validate.py", "research": "research_validate.py", "nbgs/wedding_ambiguous": "weddings_validate.py", "conflicts": "resolver/conflicts_validate.py"}.get(JOB, "validate.py")
QUEUE, CLAIMED, OUT = (os.path.join(WORK, d) for d in ("queue", "claimed", "out"))
CONCURRENCY = int(sys.argv[1]) if len(sys.argv) > 1 else 6
SHARDS_PER_AGENT = int(sys.argv[2]) if len(sys.argv) > 2 else 3
AGENT_TIMEOUT_S = 90 * 60
MAX_ROUNDS = 3


def log(msg: str) -> None:
    line = f"{datetime.now().strftime('%H:%M:%S')} {msg}"
    print(line, flush=True)
    with open(os.path.join(WORK, "supervisor.log"), "a") as f:
        f.write(line + "\n")


def hc(*args: str) -> dict:
    out = subprocess.run(["hc", *args], capture_output=True, text=True)
    try:
        return json.loads(out.stdout or "{}")
    except ValueError:
        return {"raw": out.stdout, "err": out.stderr}


def valid(shard: str) -> bool:
    out = os.path.join(OUT, shard.replace(".jsonl", ".json"))
    if not os.path.exists(out):
        return False
    r = subprocess.run(
        ["python3", "-I", os.path.join(HERE, VALIDATOR), os.path.join(CLAIMED, shard), out],
        capture_output=True, text=True)
    return r.returncode == 0


def concurrency() -> int:
    """Live-tunable: family/work/concurrency holds the pool size."""
    try:
        return max(0, int(open(os.path.join(WORK, "concurrency")).read().strip()))
    except (OSError, ValueError):
        return CONCURRENCY


def queued() -> int:
    return len([n for n in os.listdir(QUEUE) if n.endswith(".jsonl")])


def requeue_invalid() -> int:
    n = 0
    for name in sorted(os.listdir(CLAIMED)):
        if name.endswith(".jsonl") and not valid(name):
            os.rename(os.path.join(CLAIMED, name), os.path.join(QUEUE, name))
            n += 1
    return n


def launch(i: int) -> dict:
    name = f"{(JOB or 'extract').replace('/', '-').replace('_', '-')}-{i}"
    prompt = (
        f"Read {SPEC} and follow it exactly. Your agent name is {name}. "
        f"Do up to {SHARDS_PER_AGENT} shards (stop earlier if claim.py prints NONE). "
        "Do not send hc messages; just stop when your shards validate OK."
    )
    d = hc("run", "--bg", "--name", name, "--cwd", REPO, "claude", "--model", "sonnet",
           "--permission-mode", "auto", prompt)
    addr = d.get("address")
    log(f"launched {name} -> {addr}")
    if not addr:
        log(f"launch failed for {name}: {d}")
        return None
    return {"name": name, "addr": addr, "started": time.time()}


def finished(agent: dict) -> str | None:
    d = hc("get", agent["addr"])
    if d.get("state") == "finished":
        return "exited"
    status = (d.get("status") or {}).get("state")
    if status in ("done", "blocked", "error"):
        return status
    if status == "idle" and time.time() - agent["started"] > 120:
        return "idle"
    if time.time() - agent["started"] > AGENT_TIMEOUT_S:
        return "timeout"
    return None


def retire(agent: dict, why: str) -> None:
    hc("kill", agent["addr"])
    hc("rm", agent["addr"])
    log(f"retired {agent['name']} ({why}); queue {queued()}, outputs {len(os.listdir(OUT))}")


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    counter = int(time.time()) % 100000 * 100  # unique agent names across restarts
    running: list[dict] = []
    for rnd in range(1, MAX_ROUNDS + 1):
        log(f"round {rnd}: {queued()} shards queued, concurrency {CONCURRENCY}")
        while queued() > 0 or running:
            while queued() > 0 and len(running) < concurrency():
                agent = launch(counter)
                counter += 1
                if agent:
                    running.append(agent)
                time.sleep(5)
            time.sleep(30)
            for agent in list(running):
                why = finished(agent)
                if why:
                    retire(agent, why)
                    running.remove(agent)
        back = requeue_invalid()
        log(f"round {rnd} done; requeued {back} invalid/missing shards")
        if back == 0:
            break
    total = len([n for n in os.listdir(CLAIMED) if n.endswith(".jsonl")])
    good = len([n for n in os.listdir(CLAIMED) if n.endswith(".jsonl") and valid(n)])
    log(f"FINISHED: {good}/{total} shards valid, {queued()} still queued")


if __name__ == "__main__":
    main()

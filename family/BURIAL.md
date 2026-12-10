# Extracting burial / resting place from obituaries

You read short snippets (the burial-related sentences of each obituary) and
record where the person was or will be laid to rest. Accuracy over coverage:
when the snippet doesn't say, use nulls.

## Workflow (shard queue)

1. Claim: `python3 -I family/claim.py <your-agent-name> burial` → prints a
   shard path in `family/work/burial/claimed/` (or `NONE`: stop).
2. Each line: `{"obituary_id", "name", "funeral_home", "passing_date", "snippet"}`.
3. Write `family/work/burial/out/<shard-name>.json`: a JSON array, one object
   per input line, same order:

```json
{"obituary_id": "mcg-1",
 "status": "interred",
 "cemetery": "St. Andrew's Anglican Cemetery",
 "community": "Newcastle",
 "detail": "spring interment"}
```

4. Validate: `python3 -I family/burial_validate.py family/work/burial/claimed/<shard>.jsonl family/work/burial/out/<shard>.json`
   — fix every error until it prints `OK`.
5. Repeat until you've done the number of shards you were asked to, or `NONE`.

Never edit anything outside `family/work/burial/out/`. Don't touch the
database, don't start subagents, don't send hc messages.

## Fields

- `status` (required), one of:
  - `interred` — buried / entombed / interred (or will be, date known or not)
  - `later` — interment at a later date / in the spring, place possibly named
  - `cremated` — cremation with no burial place named
  - `scattered` — ashes scattered (place in `detail`)
  - `columbarium` — ashes placed in a columbarium/niche (name in `cemetery`)
  - `unknown` — the snippet doesn't say (e.g. only "a memorial service")
  If a place is named for a later interment, status is `later` and fill `cemetery`.
- `cemetery`: the cemetery's proper name as written, expanded where the text
  makes it clear ("the parish cemetery" after "St. Patrick's Church, Nelson" →
  "St. Patrick's Parish Cemetery"; otherwise keep "parish cemetery"). Fix
  obvious case/spacing only. Null if none named.
- `community`: the place the cemetery is in ("Newcastle", "Chatham",
  "Lower Newcastle", "Red Bank"), only if stated or clearly attached
  (e.g. "St. Mary's Cemetery, Newcastle"). Don't guess from the funeral home.
- `detail`: short free text for anything notable ("spring interment",
  "Veterans' Section", "family plot", "ashes scattered at sea"), else null.

Ignore cemeteries mentioned for *other* people (e.g. "predeceased by his wife,
buried in…" only counts if it's clearly about this person's own resting place,
like "laid to rest beside his wife in…" — which does count).

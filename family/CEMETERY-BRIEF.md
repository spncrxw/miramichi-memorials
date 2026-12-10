# Cemeteries — brief

Show each person's resting place, and give each cemetery its own page listing
everyone known to rest there. Read `AGENTS.md`, `README.md` (design and
accessibility), `family/BURIAL.md` (what extraction produces) and the family
tree code before starting: `migrations/0003_family_tree.sql`, `lib/family.ts`,
`app/person/[id]/page.tsx`, `components/family/*`.

## Input
Burial extraction outputs, one object per obituary:
`{obituary_id, status, cemetery, community, detail}` (status: interred | later |
cremated | scattered | columbarium | unknown). They are being produced right now
on two other machines and will be copied to `family/work/burial/out/*.json`
(inputs in `family/work/burial/claimed/*.jsonl`). A few may exist when you
start; build against those plus hand-made samples, and make everything rerun
cleanly on the full set (~6,900 obituaries) later.

## Build
1. `migrations/0004_cemeteries.sql`: `cemeteries` (id, slug unique, name,
   community, aliases JSON, burial_count) and `burials` (obituary_id PK →
   obituaries, status, cemetery_id → cemeteries nullable, cemetery_raw,
   community_raw, detail). Indexes for "people in cemetery X" and
   "cemetery of obituary Y". FTS not required.
2. `family/cemetery/` (Bun + TypeScript, `bun family/cemetery/index.ts`):
   normalize cemetery names into cemeteries — the same cemetery is written
   many ways ("St. Michael's Basilica Cemetery", "St. Michael's Cemetery,
   Chatham", "Saint Michaels cemetery"). Fold case/punctuation/Saint↔St.,
   strip trailing community, use community to keep apart same-named
   cemeteries in different places ("St. Andrew's" in Newcastle vs Chatham),
   and leave a generic name ("the parish cemetery", "family plot") unlinked
   unless context identifies it. Produce a report of clusters for spot checks
   (biggest clusters, all clusters with 2+ name variants, unlinked names).
   Output `family/work/cemeteries.sql` (full idempotent replacement: DELETE
   then INSERTs, no BEGIN/COMMIT, statements < 100 KB) for D1 import.
3. UI: person page (subject with own obituary) shows "Resting place: <name>,
   <community>" linking to `/cemetery/<slug>`, or the status in words
   ("Interment later", "Cremated", "Ashes scattered — <detail>"). Obituary
   page: the same line, small. New `/cemetery/<slug>` page: the cemetery,
   its community, and everyone there (name, years, link to their person page
   if they're in the tree, else their obituary), sorted by surname; and a
   `/cemeteries` index grouped by community. Match the site's look and its
   rules (works without JS, accessible, bounded queries, D1 ≤ 100 bound
   parameters). Add a link from `/family-tree` to `/cemeteries`.

## Constraints
Files you own: `migrations/0004_cemeteries.sql`, `family/cemetery/**`,
`family/work/cemeteries.sql`, `lib/cemetery.ts`, `app/cemetery/**`,
`app/cemeteries/**`, plus small additions to `app/person/[id]/page.tsx`,
`app/obituary/[id]/page.tsx`, `app/family-tree/page.tsx`. Don't edit anything
else (extraction agents are writing `family/work/`; the coordinator owns
the rest). Never touch the production database, never deploy, never commit.
Test locally: `bun run dev` serves http://localhost:1338 with a local D1
(see `family/fixtures/load.sh` for how the family-tree fixture was loaded
into the alchemy local D1; apply 0004 the same way). Run `bunx tsc --noEmit`
and `bun run lint` before reporting.

Report with `hc send t14c "<summary> — files changed — report path"` when done or stuck.

# Importer fixes — brief

Goal: every obituary from the Miramichi funeral homes ends up in the database
with its full text. Two audits found the gaps; read both reports first:
- `/private/tmp/claude-501/s/473511436739/scratchpad/audit/adams/FINDINGS.md` (+ `missing.json`, `incomplete.json`, `site_unmatched.json`)
- `/private/tmp/claude-501/s/473511436739/scratchpad/audit/york/FINDINGS.md` (+ `all.json`, `missing.json`)
Jardine and Northumberland are complete; don't change their importers.

Read `AGENTS.md`, `lib/sync.ts`, `lib/db.ts` (upsert/merge rules — enriched
text must never be clobbered), and `lib/sources/*` before changing anything.

## Fixes
1. **Miramichi Valley (York group)** — `lib/sources/york.ts`: replace the
   20-item RSS with the Tribute Center JSON API the audit documents
   (`GetObituariesExtended`, `DomainId` header, pageSize 50, page until
   empty). Keep the `york-<Id>` id scheme so the 8 existing rows match. Map
   full HTML (sanitize via `lib/clean.ts` like the other sources), birth /
   death dates (America/Moncton `YYYY-MM-DD`, see `toLocalDate`), residence,
   service details, portrait. Inclusion rule: keep a record if its serving
   location is Miramichi Valley Funeral Home, OR its text matches
   `/Miramichi Valley (Chapel|Funeral Home)|New Bandon/i`; drop incidental
   Miramichi mentions. Incremental syncs page newest-first and stop like the
   other feeds (`syncPagedFeed` in sync.ts).
2. **Adams** — `lib/sources/adams-cfs.ts` + `enrichAdams` in `lib/sync.ts`:
   - make `namesMatch` robust to what the audit found: accented letters
     dropped on the site ("Ccile" vs "Cécile"), literal `quot`, quoted or
     parenthesised nicknames, credentials/titles (RN, R.N., BN, Rev, Dr, Mrs,
     Sr, Jr, Sister, Father), a leading initial on one side ("M. Isabel" vs
     "Isabel"). Prefer comparing accent-folded tokens and the detail slug.
     Don't create false matches (verify on the audit's candidates: the
     ~63 clear matches should match; "Paul Thompson" vs "T. Thompson" must not).
   - search the previous, same and next month listings.
   - create rows for site-only obituaries (no feed record): id `adams-<slug>`,
     from the detail page (name, dates if present, body, portrait, source_url).
     Never duplicate a row that exists under an `mcg-` id (match first).
   - retry rows marked `notfound` once after the matcher changes (a full
     sweep should reset them).
3. **Private records**: a record the feed marks private must be removed from
   the DB on any sync that sees it (check why mcg-54173 survived). Rows that
   vanish from the York API (york-49058399) should be removed by a full sync.
4. **A local runner for big backfills** — the Worker can't run a multi-hour
   full sync. Restore `scripts/sync.ts` (`bun run sync`, `bun run sync:full`)
   that runs `runSync()` from Node/Bun against a D1 binding from wrangler's
   `getPlatformProxy` (local by default; remote production only with an
   explicit `--remote` flag), by populating the context OpenNext's
   `getCloudflareContext()` reads (check `@opennextjs/cloudflare`'s source for
   the global it uses). The portraits step needs the IMAGES binding; make it
   skip cleanly when the binding is unavailable. Database id for production:
   `d58f7564-87e0-408f-bb0a-37f0040178ad` (name `miramichi-memorials`).

## Testing — local only
Test against a LOCAL D1 (getPlatformProxy without --remote): apply
`migrations/*.sql` to it, seed a slice of real rows if useful (read-only
`bunx wrangler d1 execute miramichi-memorials --remote --json --command "SELECT ..."`
is fine), then run your runner in full and incremental modes and check the
results (Adams matches, York counts by rule, no duplicates). Be polite to the
funeral homes' sites: identify as `MiramichiMemorials/1.0`, ≤ 2 requests/s.

Never write to the production database, never deploy, never commit. Files you
own: `lib/sources/**`, `lib/sync.ts`, `lib/clean.ts`, `scripts/**`,
`package.json` scripts. Other agents work in this repo at the same time (UI
in `app/family-tree`, `app/person`, `lib/family.ts`, `components/family`;
extraction in `family/work`) — don't touch their files. Run `bunx tsc --noEmit`
and `bun run lint` before reporting.

Report with `hc send t14c "<summary> — files changed — how to run the backfill"`
when done or stuck. Write longer notes to `family/IMPORTER-NOTES.md`.

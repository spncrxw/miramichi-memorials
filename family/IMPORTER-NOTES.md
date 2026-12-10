# Importer fixes: notes

Brief: `family/IMPORTER-BRIEF.md`. Nothing was written to production, deployed
or committed. All testing ran against a local D1 (`.wrangler/state`) seeded
with production's 1,600 Adams and 8 York rows (read-only SELECT).

## Running the backfill

```sh
bun run sync:local-db        # once: create/migrate the local D1 copy
bun run sync:full            # full sync against the local copy (~13 min)
bun run sync                 # incremental against the local copy
bun run sync -- --adams      # only the Adams step (+ the MCG private list)
bun run sync:full -- --only=york   # only some steps: mcg, mcg-private, tukios,
                                   # york, adams-enrich, portraits

bun run sync:full -- --remote   # PRODUCTION: full backfill (needs `wrangler login`)
bun run sync -- --remote        # PRODUCTION: incremental
```

The `sync` scripts run under **Node via tsx** (`tsx` is a devDependency):
wrangler refuses remote bindings under Bun (bun issue 39247), so `--remote`
needs Node. `bun run` only launches the script; tsx runs it on Node.

`--adams` runs just `mcg-private` + `adams-enrich`. A partial run is logged
in `sync_log.mode` as e.g. `incremental:mcg-private,adams-enrich` and does
not touch `last_sync_at`, so it never makes the Worker's cron think the
archive is fresh.

`scripts/sync.ts` gets a D1 binding from wrangler's `getPlatformProxy`
(`scripts/wrangler.local.jsonc`, or `scripts/wrangler.remote.jsonc` with
`remote: true` on the binding) and installs it where
`getCloudflareContext()` looks (`globalThis[Symbol.for("__cloudflare-context__")]`,
see `@opennextjs/cloudflare/dist/api/cloudflare-context.js`). There is no
IMAGES binding, so the portraits step skips with a note; the deployed cron
copies new portraits at 60 per run, about 520 (York and Adams) after the
backfill, so roughly 9 runs (4–5 hours).

The production backfill has to run from a machine adamsfh.ca doesn't block,
such as this Mac (see "Adams blocks the Worker" below). It never runs `--remote`
without the flag.

## Results (local full run on the production seed)

| | before | after |
|---|---|---|
| Miramichi Valley (York) rows | 8 | 540 (224 labelled MV, 266 by chapel/New Bandon text, 50 Upper Miramichi) |
| York rows with birth/death dates | 0 | 443 / 490 |
| Adams feed rows with text ≥ 40 chars | 1,387 | ~1,505 |
| Adams site-only rows (`adams-<slug>`) | 0 | 30 |
| Adams rows whose text got shorter | n/a | 0 |
| Duplicate Adams rows created | n/a | 0 |

- **York**: kept if the serving location is Miramichi Valley, or the text
  names the chapel or New Bandon, or (user decision) the person lived in
  Upper Miramichi. Upper Miramichi means the residence field names
  Boiestown / Upper Miramichi / Holtville / Ludlow / McNamee / Hayesville, or
  the obituary's opening says so ("Gary Miner of Boiestown", "passed away …
  in Boiestown"). Guards: only the first 300 characters, cut at "born",
  "survived by", "predeceased", "daughter/son of"; not "formerly/originally
  of"; not Upper Miramichi Regional High / the Lions Club. On the audit's dump
  that adds 50 notices to 490. I hand-checked all 50. Nearly all state Upper
  Miramichi residence. 5 died in Boiestown (4 at the Central NB Nursing
  Home), and 1, Norma Clowater, matched only because she worked at that
  nursing home (a borderline call). The
  community list is `UPPER_MIRAMICHI` in
  `lib/sources/york.ts`. A web search confirmed those five communities belong to
  the rural community; it has sixteen, so add others (Bloomfield Ridge,
  Priceville, Taxis River…) once confirmed.
  The full sync removes york-49058399 (Evan Mullin, gone from the API) and 2
  rows mentioning Miramichi only in passing: york-49902085 Paul Banks
  (fishing on the Miramichi) and york-50299433 Irene Dickison (lived in
  Miramichi, of Fredericton). Troy Moir of Boiestown is now kept.
  **After deploying the widened rule**, backfill it with
  `bun run sync:full -- --remote --only=york` (~2 min, 120 API pages).
  Incremental syncs only look at the newest pages.
- **Adams matching**: all 63 "clear match, never tried" rows match. Every
  candidate the audit listed (accent-dropped labels, `quot`, RN/R.N., Rev/Sr,
  nicknames, leading initials) resolves, and "Paul Thompson" vs the
  "T. Thompson" listing does not match on the label. Listings left over get a
  second pass: the detail page's full name plus death date (±1 day). That
  correctly attached 13 more, including T. Paul Thompson, J. Beverly Watling,
  C. Gwen Foley-Walsh, Cornelia/Cori Arnoldus, Bryon/Byron Sweezey,
  Jacques Arseneault/Arsenault and James Andrew McLeod/MacLeod. Checked against
  the 1,028 rows already enriched with a known page, the name matcher agrees
  on all but 2 (both explained below).
- **Site-only**: 30 created. That is the audit's 29, minus James Andrew McLeod
  and Lomer J. Thériault (both already in the feed and matched), plus Harold
  F. Taylor, Keith MacNaughton and Todd C. Gilliss, which the audit listed as
  "fuzzy" but whose feed candidates are other people (Roland/Joyce Taylor,
  R. Murray MacNaughton, Dorothy Gilliss).
- **Thomas J. Conroy** (mcg-48321): private in the feed but listed publicly on
  adamsfh.ca. Not published: the sync respects the feed's private flag for
  site-only notices. Say if the site's public listing should win.

## Bugs found beyond the brief

1. **Enriched text was being clobbered.** `mergeIncoming` (lib/db.ts) only
   protects enriched text from an *empty* feed body. 65 old Adams feed records
   carry a 15–37 character stub, so any full sync replaced their scraped
   obituaries (and source URLs) with the stub. Production hasn't been hit only
   because no full sync has run since Aug 9. Guarded in `lib/sync.ts`
   (`keepEnrichedText`): an enriched row keeps its text unless the feed's is at
   least as long. db.ts is untouched; it may deserve the same rule.
2. **Mis-enriched rows.** The old matcher compared first names only, so
   mcg-41404 "Mary Irene MacDonald" holds Mary Lourdes MacDonald's obituary
   (both rows point at MaryLourdes-MacDonald). The sweep now re-fills a row
   when another row owns its page and it matches its own page. Other rows
   sharing a page are true duplicates in the MCG feed (same person posted
   twice): mcg-36769/36770, 38865/41474, 42078/42079, 28744/29443. Left alone.
3. **mcg-54173 wasn't private; it was deleted.** MCG re-posted Suzanne G.
   Barry as mcg-54174 16 minutes later, and incremental syncs never look back
   that far. A full sync now removes Adams rows gone from the feed (guarded:
   only if the feed listed at least 90% of them). Jardine has 0 such rows; it
   is counted, never touched.
4. **Private records from any sync.** The MCG API filters `private=true`
   (4 records today), so every sync now fetches that list in one request and
   deletes those ids, however old.
5. **Stubs counted as text.** About 300 Adams rows have only a line such as "Vigil
   prayers at 7 pm", and rowsNeedingEnrichment's 40-character threshold calls
   that text. The sweep re-fills unenriched rows under 300 characters when the
   page has more. Most are from before 2012, which the site doesn't cover.
6. **Old MCG dates are a day early.** Pre-2020 records are stamped
   `T00:00:00.000Z`, which `toLocalDate` turns into the previous day in
   Moncton (site: Nov 11, DB: Nov 10). Not changed (shared with Jardine).
   The Adams date check tolerates ±1 day.
7. **D1's `changes` count includes FTS trigger writes** (one deleted row
   reports 5), so `removed` was inflated; now counted per row.
8. `ADAMS_ENRICH_SINCE` was 2012-06-01, which skipped the site's first months.
   It is now 2011-12-01.

## Adams blocks the Worker (HTTP 403)

- Every production sync since **2026-08-14 18:56 UTC** got 403 from
  adamsfh.ca. Last successful enrichment: 2026-08-12. The first failure was a
  detail page (`GET /obituary/Donald-Frank`). After that, both the month
  search (`POST /pax/obitsrch`) and detail pages failed, every run, through
  today (~5,400 runs).
- From this Mac (residential IP), the same code got 200 on every request:
  about 180 month listings and about 300 detail pages per full run, three full
  runs, no 403.
- adamsfh.ca is behind Cloudflare (`server: cloudflare`, `__cf_bm` bot-
  management cookie). Requests from a Cloudflare Worker come from Cloudflare's
  own network and carry a `CF-Worker` header, which bot rules commonly block.
  I couldn't confirm this from a Worker without deploying.
- yorkfh.com's RSS also returned 403 to the Worker from Aug 25 to Oct 6, then
  recovered. The new York source (api.secure.tributecenteronline.com) is plain
  IIS, with no Cloudflare in front; MCG and Tukios work from the Worker.
- Code change: a 403 now raises `AdamsBlockedError`. The Worker's Adams step
  stops at the first one, logs one error, and marks nothing notfound. Before,
  it logged up to 20 per run.
- **Decided:** Adams enrichment runs every 6 hours from the Mac mini (see
  "Scheduled Adams enrichment" below).

## Other notes

- York residence (`PlaceOfResidence`) has no column in `obituaries`, so it is
  not stored. The API names no service venue; funeral date/time come from
  `LastServiceDate`. `source_created_at` (no posting time in the API) is kept
  from the old RSS rows and null for new ones.
- York names use `KnownAs` when present ('Charles "Chuck" Corey'), else
  `FullName`. Portraits use the full-size "Origin" image.
- Incremental Adams: at most 40 rows from their newest 3 months, as before.
  It also looks once per month at the listing from two months back for new
  site-only notices (`sync_state.adams_discovered_ym`), giving the feed time
  to catch up. If a feed record turns up later for a site-only notice, it
  takes over the text and the `adams-` row is deleted (tested).
- Bumping `ADAMS_MATCHER_VERSION` in lib/sync.ts makes the next sync retry
  every `notfound` row once. A full sync always does.
- `toLocalDate` now accepts zone-less timestamps (Tribute Center) as local
  dates. MCG's zoned timestamps behave as before.
- All requests send `MiramichiMemorials/1.0`. Sites get at most 2 requests per
  second (550 ms between Adams requests, 600 ms between York pages; MCG and
  Tukios paging slowed to 400 ms).

## Scheduled Adams enrichment (Mac mini)

`scripts/launchd/`:

- `adams-sync.sh`: runs `node_modules/.bin/tsx scripts/sync.ts --remote
  --adams` from the checkout it lives in. It holds a lock so runs never
  overlap, writes timestamped start/exit lines, and sources
  `~/.config/miramichi-memorials/sync.env` if present.
- `ca.miramichimemorials.adams-sync.plist.template`: a LaunchAgent that runs
  every 6 hours (`StartInterval` 21600) and once at load, logging to
  `~/Library/Logs/miramichi-memorials/adams-sync.log`.
- `install.sh`: renders the plist with this checkout's path and `node`'s
  location (launchd's PATH is bare), checks `bun install` and wrangler auth,
  then `launchctl bootstrap gui/$UID`. Also `--dry-run` (print plist) and
  `--uninstall`.

What the mini needs:

1. A checkout of this branch somewhere outside `~/Documents`, `~/Desktop`
   and `~/Downloads` (macOS privacy prompts block launchd jobs there), e.g.
   `~/code/miramichi-memorials`. Keep it up to date (`git pull`) after
   importer changes. The job runs whatever is checked out.
2. `bun install` in it (brings `tsx` and `wrangler`), and Node 22+ on PATH
   (Homebrew `node`) when running `install.sh`.
3. Cloudflare credentials for the user the job runs as: either
   `bunx wrangler login` (OAuth; it refreshes itself), or, sturdier for a
   headless box, `~/.config/miramichi-memorials/sync.env` with
   `CLOUDFLARE_API_TOKEN=` (a token with D1 edit on the SPNCR Co. account)
   and `CLOUDFLARE_ACCOUNT_ID=4fb373e0a3ebe038587fc1ff2384aee8`.
4. Then `scripts/launchd/install.sh`. It runs once immediately; check the log.

Each run is small: the MCG private list (1 request), then up to 40 Adams rows
from their newest 3 months (a few month listings and detail pages). Once a
month it also checks the listing from two months back for site-only notices.
The Worker's own Adams step still runs and still gets 403. It costs one error
line per run and can be removed from the Worker later.

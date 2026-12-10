# Miramichi Memorials

A community archive of obituaries from the funeral homes serving Miramichi, New
Brunswick — gathered in one place with full text, cached in a database, and
kept current automatically.

## Sources

| Funeral home | How | Coverage |
| --- | --- | --- |
| Jardine Funeral Home & Crematorium | MCG Media API (full text) | Includes the legacy Bell's and Davidson's archives |
| Northumberland Funeral Home | Tukios API (full text, birth dates, per-person URLs) | Complete archive |
| Adams Funeral Home Ltd. | MCG Media API + full text scraped from adamsfh.ca | Announcements to ~2007; full text ~2013→ |
| Miramichi Valley Funeral Home (York FH) | RSS feed, filtered to Miramichi services | Recent notices |

The MCG and Tukios APIs are the same public endpoints the funeral homes' own
websites call from the browser — structured JSON, no HTML scraping. Adams only
pushes bare announcements to the shared feed, so an enrichment step scrapes
their site's month listings and detail pages (politely, with retries and
delays) to fill in the full obituary text and per-person links. Records
flagged private at the source are skipped and deleted locally if they become
private later. Enriched text is never clobbered by a re-sync of the bare feed.

## Storage

Cloudflare D1 (SQLite), bound to the site Worker as `DB`. The schema lives in
`migrations/` and is applied by Alchemy on deploy. The primary is pinned to
eastern North America (`enam`), the closest D1 location to New Brunswick.

Full-text search over names and obituary text (SQLite FTS5); obituary HTML is
sanitized on ingest.

## Auto-fetch

A small cron Worker (`cron/worker.ts`) fires every 30 minutes and calls the
site's `/api/cron` over a service binding. That endpoint runs an incremental
sync when the cache is older than 30 minutes (~2s — it re-checks the newest
records of each feed and stops when nothing new appears). An empty database
triggers a full backfill automatically.

- `GET /api/sync` reports cache status; `POST /api/sync` forces a refresh.

## Running locally

```bash
bun install
bun run dev         # alchemy dev: next dev at localhost:1338 with an emulated local D1
```

The local database starts empty; `curl -X POST localhost:1338/api/sync` fills
it (the first run is a full backfill and takes a while).

## Deploying to Cloudflare

Production: **https://miramichimemorials.ca** (SPNCR Co. account; the zone's
DNS is on Cloudflare, and the domain is attached to the site Worker). Infrastructure is declared in `alchemy.run.ts`: the D1 database, the
Next.js site Worker (built with OpenNext), and the cron Worker.

```bash
bun run deploy      # alchemy deploy --stage prod --profile spncr --yes
```

Other stages (`bun alchemy deploy --stage <name> --profile spncr --yes`) get
their own database and Workers with derived names.

Next.js is pinned to 16.4.x: Next 16.5's manifest format breaks the OpenNext
release Alchemy pins (`@opennextjs/cloudflare` 1.20.13) with
`ReferenceError: e is not defined` on every request.

## Family tree

`/family-tree` and `/person/<id>` show a person graph built from the
obituaries' text (tables in `migrations/0003_family_tree.sql`). The pipeline
lives in `family/` and runs offline:

1. **Extraction** (`family/EXTRACTION.md`, schema `family/extraction.schema.json`):
   Claude Code agents read 50-obituary shards from a queue
   (`family/claim.py`, checked by `family/validate.py`) and write the subject
   plus every named relative. `family/supervise.py` keeps a pool of short-lived
   herdr agents running per machine (`FAMILY_JOB=burial|adjudicate` runs the
   other queues).
2. **Resolution** (`family/resolver/`, see its README): merges duplicate
   notices and the same person named in different obituaries, scores each
   merge, and writes `people`, `person_obituaries` and `relationships` as
   `family/work/resolved.sql` for D1. Links scoring 0.5–0.85 are shown as
   "possible".
3. **Judging** (`family/ADJUDICATION.md`): uncertain matches go to agents;
   their decisions are read back on the next resolver run.

Everyone is shown, living or not; people named only as survivors are
"status unknown", never "living".

## Design & accessibility

The look is drawn from the place: a dawn-mist palette, a hand-drawn purple
violet (New Brunswick's provincial flower), and a closing panorama of the
river — spruce banks, low mist, lupines, a salmon rising. Notices can be
browsed by year or by community (Chatham, Newcastle, Loggieville, …).

A **Display** panel (top right) offers larger text, high contrast, and reduced
motion; choices persist per device and are applied before first paint. All
motion also respects the system `prefers-reduced-motion` setting, and the site
works without JavaScript.

## Notes

- Dates from the feeds are Atlantic-time midnights; they're stored as plain
  `YYYY-MM-DD` in America/Moncton to avoid off-by-one-day drift.
- All scrapers identify as `MiramichiMemorials/1.0` and pace their requests.
- Per-notice Open Graph cards are generated at `/obituary/<id>/opengraph-image`
  for tasteful sharing previews.

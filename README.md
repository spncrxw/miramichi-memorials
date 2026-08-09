# Miramichi Memorials

A community archive of obituaries from the funeral homes serving Miramichi, New
Brunswick — gathered in one place, cached locally, and kept current
automatically.

## Sources

| Source | How | Coverage |
| --- | --- | --- |
| Jardine Funeral Home & Crematorium | MCG Media API | Includes the legacy Bell's and Davidson's archives |
| Adams Funeral Home Ltd. | MCG Media API | |
| Northumberland Funeral Home | MCG Media API | |
| Miramichi Valley Funeral Home (York FH) | RSS feed, filtered to Miramichi services | Recent notices only |

The first three homes publish through MCG Media (the platform behind
MightyMiramichi's funeral announcements), which exposes the same public JSON API
their own websites call — no HTML scraping needed. Records flagged `private` at
the source are skipped, and deleted locally if they become private later.
Every notice links back to the funeral home's own page for condolences.

## How it works

- **Database** — SQLite via `better-sqlite3` at `data/memorials.db` (created on
  first run, gitignored). Full-text search over names and obituary text with
  FTS5. Obituary HTML is sanitized on ingest.
- **Auto-fetch** — `instrumentation.ts` starts a background scheduler with the
  server: it checks every 5 minutes and runs an incremental sync when the cache
  is older than 30 minutes. Incremental syncs re-check the newest ~150 records
  and stop once nothing new appears (~2 s). An empty database triggers a full
  backfill (~8,000 notices, a few minutes) automatically.
- **API** — `GET /api/sync` reports cache status; `POST /api/sync` triggers a
  refresh by hand.

## Running

```bash
npm install
npm run sync        # optional: seed the database up front (full backfill on first run)
npm run dev         # or: npm run build && npm start
```

Other commands:

```bash
npm run sync:full   # force a complete re-fetch
```

## Notes

- Dates from the API are Atlantic-time midnights; they're stored as plain
  `YYYY-MM-DD` dates in America/Moncton to avoid off-by-one-day drift.
- The scraper identifies itself with a `MiramichiMemorials/1.0` user agent and
  paces its requests (~5/s during backfill, one small page most of the time).

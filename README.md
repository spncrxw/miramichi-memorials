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

SQLite via `@libsql/client`, in one of two modes:

- **Local file** (default): `data/memorials.db`, created on first run, gitignored.
- **Hosted (Turso)**: set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. Same
  schema, same code — this is the mode for Vercel, where the filesystem is
  ephemeral.

Full-text search over names and obituary text (SQLite FTS5); obituary HTML is
sanitized on ingest.

## Auto-fetch

- **Everywhere**: page views schedule a post-response staleness check
  (`next/server` `after()`); if the cache is older than 30 minutes, an
  incremental sync runs in the background (~2s — it re-checks the newest
  records of each feed and stops when nothing new appears). An empty database
  triggers a full backfill automatically.
- **Local / self-hosted**: `instrumentation.ts` also starts an interval
  scheduler (checks every 5 minutes).
- **Vercel**: `vercel.json` adds a daily cron backstop (`/api/cron`) for
  zero-traffic days. The interval scheduler is disabled there.
- `GET /api/sync` reports cache status; `POST /api/sync` forces a refresh.

## Running locally

```bash
npm install
npm run dev         # first page view kicks off the initial backfill
```

Or seed up front:

```bash
npm run sync        # incremental (full backfill on first run)
npm run sync:full   # complete re-fetch + full enrichment sweep
```

## Deploying to Vercel

Production: **https://miramichi-memorials.vercel.app** (project
`miramichi-memorials`, database on Turso in `aws-eu-west-1`).

1. Create a database on [Turso](https://turso.tech) (free tier is plenty):
   `turso db create memorials`, then grab the URL and an auth token.
2. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in the Vercel project.
3. Seed it from your machine (fast, and avoids a long first request):
   `TURSO_DATABASE_URL=… TURSO_AUTH_TOKEN=… npm run sync:full`
4. `vercel deploy` (or connect the repo). The daily cron in `vercel.json` and
   per-visit refresh keep it current from there.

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

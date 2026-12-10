# Family tree UI — brief

Build the public family-tree pages for Miramichi Memorials (Next.js 16 on
Cloudflare Workers via OpenNext, D1 database). Read `AGENTS.md`, `README.md`
(design & accessibility section), and the relevant Next.js docs in
`node_modules/next/dist/docs/` before writing code.

## Data contract (fixed — do not change)
`migrations/0003_family_tree.sql`: `people`, `person_obituaries`,
`relationships` (+ `people_fts`). Read its comments. Key semantics:
- `relationships.type = 'parent'` means person_a is a parent of person_b;
  `spouse`/`sibling` are symmetric (stored once). `qualifier` step/half/
  adoptive/former/partner. `status` is 'confirmed' or 'possible' — possible
  links MUST be shown, visibly marked (e.g. dashed line + "possible match"
  label with an explanation), never presented as fact.
- Everyone is shown, living or not; `is_deceased` may be NULL (unknown) —
  don't show "living" for unknown.
- `people.obituary_id` is the person's own obituary (link to /obituary/<id>);
  `person_obituaries` lists every obituary a person is mentioned in.
The tables are empty in production until the pipeline runs. Build against
local fixture data (below).

## What to build
1. `lib/family.ts` — server-side data access, same pattern as `lib/db.ts`
   (`getCloudflareContext({ async: true })` → `env.DB`, prepared statements,
   D1 limit of 100 bound parameters). Do not edit `lib/db.ts`.
2. `/family-tree` (`app/family-tree/page.tsx`): search people by name
   (people_fts, prefix match like the obituary search), browse by surname,
   a short intro explaining the tree is built automatically from obituary
   text and may contain errors, with "possible" links explained.
3. `/person/[id]` (`app/person/[id]/page.tsx`): profile (names incl. maiden
   name and nicknames, dates, places), a family view centred on the person —
   parents, spouse(s), siblings, children, with the ability to move to any
   relative's page; ideally two generations up and down. Links to the
   person's own obituary and every obituary mentioning them. Metadata/OG
   tags like the obituary pages.
4. A "Family tree" link on each obituary page to the subject's person page
   (`app/obituary/[id]/page.tsx` — small, self-contained addition; it's the
   only existing page you may edit, plus adding a nav link in
   `app/layout.tsx` if the site has a nav).

## Constraints
- Match the site's look (dawn-mist palette, typography, the Display panel's
  larger text / high contrast / reduced motion) and its rule that everything
  works without JavaScript. Render the tree as server-rendered HTML/SVG; no
  heavy client libraries. Accessible: the tree must also make sense to a
  screen reader (e.g. lists of relatives by relation).
- Bounded queries (a family view is a few indexed lookups, not a graph walk
  over the whole table).
- Files you own: `lib/family.ts`, `app/family-tree/**`, `app/person/**`,
  `components/family/**`, `family/fixtures/**`, plus the two small edits
  above. Don't edit anything else; other agents work in this repo at the
  same time. Never touch the production database, never deploy, never
  commit.

## Local testing
`bun run dev` serves the site at http://localhost:1338 with an emulated local
D1 that has all migrations applied (it starts empty). Write a fictional
fixture (`family/fixtures/seed.sql`: a few obituaries + ~30 people over 4
generations, including step/half/former links, a 'possible' link, unknown
is_deceased, a person with many children) and load it with
`bunx wrangler d1 execute <the local database> --local --file ...`, or with
whatever `alchemy dev` documents for its local D1 (find where its state
lives under `.alchemy/`). Check pages with curl. Run `bunx tsc --noEmit` and
`bun run lint` before reporting.

Report with `hc send t14c "<summary> — <list of files changed>"` when done or stuck.

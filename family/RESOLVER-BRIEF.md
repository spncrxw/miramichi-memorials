# Family tree resolver — brief

Turn per-obituary extractions into one person graph: deduplicated people,
the obituaries each appears in, and relationships between them, with
confidence. This is entity resolution over ~8,000 obituaries from one
community (Miramichi, NB) — lots of shared surnames (Mills, LeBlanc,
MacDonald, Savoie, Robichaud...), so naive name matching is wrong.

## Inputs
- `family/work/out/*.json` — extraction outputs (schema:
  `family/extraction.schema.json`, rules: `family/EXTRACTION.md`). Only a few
  exist now; more arrive over the next hours (6 agents are writing them).
  Build and test on what exists; the code must run on the full set later.
- `family/work/claimed/*.jsonl` — the input shards (obituary id, name,
  funeral home, passing/birth dates, body text).
- Read-only access to production D1 for anything else (obituary metadata):
  `bunx wrangler d1 execute miramichi-memorials --remote --json --command "SELECT ..."`.
  SELECT only. Export what you need to a local file once; don't query per row.

## Output contract (fixed): `migrations/0003_family_tree.sql`
`people`, `person_obituaries`, `relationships` (+ `obituary_extractions`,
which stores each obituary's raw extraction JSON). Read the comments there.
Everyone is shown (living or not). Relationship `status`: 'confirmed' when
confidence ≥ 0.85, 'possible' for 0.5–0.85; below 0.5 don't emit an edge.

## What to build
`family/resolver/` — a Bun + TypeScript program (`bun family/resolver/index.ts`)
that reads all outputs and writes `family/work/resolved.sql`: a full,
idempotent replacement of the four tables (DELETE then INSERTs; D1 import
files must not contain BEGIN/COMMIT; keep each statement < 100 KB).

1. **Subjects.** Every obituary (including the ~235 with no text — take
   name/dates from the obituaries table) gives a subject person. Duplicate
   obituaries of the same person (same funeral home posting twice, or two
   homes) must merge into one person (e.g. mcg-43419/mcg-43420 Barry
   Donovan; tuk-c18f…/tuk-df4e…/tuk-95981… Dani). Use name + death date
   proximity + text similarity.
2. **Mentions → people.** Each relative mention is a person node within its
   obituary. Then merge mentions across obituaries that are the same person:
   - a mention matching another obituary's **subject** (e.g. "predeceased by
     his brother George Mills" ↔ George Mills' own obituary): name match
     (given names incl. nicknames/initials, surname or maiden name),
     consistent dates (a predeceased relative died before this obituary; a
     survivor died after it), place, and **corroboration** — the strongest
     signal is reciprocity (A's obituary names B as wife; B's names A as
     husband) or shared relatives (both name the same parents/siblings).
   - mentions in two obituaries that are the same living person (siblings'
     obituaries both name sister "Jean Fitzpatrick of Miramichi") —
     merge when the relational context agrees (both are a sibling of two
     people who are themselves siblings, etc.).
   Score each merge; record the score. Don't merge on name alone when the
   name is common in the corpus — measure name frequency.
3. **Edges.** Convert relations to the three edge types relative to the
   subject: spouse/partner/former_spouse → spouse (qualifier partner/former);
   parent/child → parent edges (step/adoptive/foster qualifiers); sibling →
   sibling (half/step); grandchild via `via_ref` → parent edges through the
   intermediate person; child_in_law → spouse of the child (`spouse_ref`);
   sibling_in_law → spouse of a sibling when `spouse_ref` says so;
   parent_in_law → parent of the subject's spouse; grandparent/aunt/niece/
   cousin → only via explicit intermediate people, otherwise keep as a
   person_obituaries mention with the relation text but no edge.
   Infer sibling edges between children of the same parents. Deduplicate
   edges; evidence = the obituary ids that support each.
4. **Stable ids.** Person ids must stay the same across reruns as more
   extractions arrive: derive from the person's anchor (their own obituary
   id if any, else the earliest obituary+ref that mentions them), e.g.
   `p_` + base32 of a hash. Document the scheme.
5. **Ambiguity queue.** Candidate merges scoring 0.4–0.85 that would change
   the graph materially go to `family/work/adjudicate/queue/*.jsonl`
   (50 per shard; each item: the two candidates with all their context and
   the evidence for/against) so LLM agents can decide them later, and the
   resolver must read their decisions back from
   `family/work/adjudicate/out/*.json` on the next run. Write
   `family/ADJUDICATION.md` (instructions for those agents, same style as
   `family/EXTRACTION.md`) and a validator.
6. **Report.** `family/work/resolve-report.md` after each run: counts
   (people, subjects, merged duplicates, edges by type/status), the
   confidence distribution, and 20 random merges + 20 random 'possible'
   edges with their evidence so a human can spot-check.

## Constraints
Files you own: `family/resolver/**`, `family/ADJUDICATION.md`,
`family/work/resolved.sql`, `family/work/adjudicate/**`,
`family/work/resolve-report.md`. Don't edit anything else (other agents are
working in `lib/`, `app/`, `scripts/` and `family/work/out`). Never write to
the production database, never deploy, never commit. No subagents.
Verify by loading `resolved.sql` into a scratch local SQLite with the
migrations applied (`sqlite3` CLI is available; FTS5 works there) and
checking integrity (every edge's people exist, no self-edges, no person
both parent and child of the same person, no cycles in parent edges).

Report with `hc send t14c "<summary> — <report path>"` when done or stuck.

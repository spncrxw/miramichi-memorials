# External family research — agent instructions

You are executing an **approved research plan** (`family/RESEARCH-PLAN.md`,
Phase B/C). Load the `family-history-planning` skill first and follow its
standards: research only what the plan covers, log every search including
negative results, cite every finding, and evaluate evidence under the
Genealogical Proof Standard (`references/evidence-evaluation.md`,
`references/citation-templates.md` in the skill).

## The job

Each work unit is one **deceased** person with an obituary in the Miramichi
Memorials archive, plus the relationships our automatic tree currently gives
them. Find independent records that **support or contradict** those
relationships and the person's birth, death, marriage and maiden-name details.

## Workflow (shard queue)

1. Claim: `python3 -I family/claim.py <your-agent-name> research` → a shard in
   `family/work/research/claimed/` (or `NONE`: stop).
2. Each line is one unit: `{unit_id, person, obituary_text, relationships[]}`.
   `relationships` items: `{rel_id, type, qualifier, status, confidence,
   other: {id, name, maiden_name, birth_date, death_date, residence},
   direction ("parent_of_subject" | "child_of_subject" | "spouse" | "sibling"),
   evidence_obituaries[]}`.
3. Research each unit (below), then write `family/work/research/out/<shard>.json`:
   a JSON array, one object per unit, same order (format below).
4. Validate: `python3 -I family/research_validate.py family/work/research/claimed/<shard>.jsonl family/work/research/out/<shard>.json`
   and fix errors until it prints `OK`.
5. Repeat until you've done the number of shards you were asked to.

Don't edit anything outside `family/work/research/out/`, don't touch the
database, don't start subagents, don't send hc messages.

## Sources, in this order (the plan's strategy, revised after the pilot)

1. **NB Genealogical Society, Miramichi Branch research database** — the
   local society's own transcriptions. Query it ONLY through the shared tool,
   which rate-limits and caches for every agent on the machine:
   `python3 -I family/nbgs.py <table> <token>` with one token (a surname, or a
   distinctive given name); tables: `weddings` (groom and bride with the
   bride's maiden surname, date: the best evidence for spouse links and maiden
   names), `births` (parents), `headstones` (dates, family plots),
   `obituaries` (older notices), `people`, `first_families`. Results cap at
   100 rows: search the rarer name of a pair and filter the rows yourself.
   Cite as: NB Genealogical Society, Miramichi Branch, "Research Database",
   <table>, record <Id no>, <names, date> (https://nbgsmiramichi.ca/nbgs_researchdb/).
   These are *derivative* (transcriptions) of original registers.
2. **Web search** (WebSearch tool) for older obituaries of the person's
   parents or spouse (pre-2005: newspapers, funeral home archives, memorial
   pages). You may open an ordinary public page with WebFetch (load it with
   ToolSearch `select:WebFetch` if it isn't loaded); cite the page.
3. **Do not use** the Provincial Archives of NB search (archives.gnb.ca) or
   Library and Archives Canada census search: both block automated agents.
   Ancestry and Find a Grave forbid automated data extraction. Don't try to
   get around any site's blocks.

Rules:
- **Deceased people only.** Research the unit's person and their deceased
  relatives (parents, a predeceased spouse). Do not search for living people
  (survivors: children, grandchildren, a surviving spouse) by name; if a
  living person appears in a record you found for someone else, record only
  what bears on the relationship.
- Use each site's normal search pages at a human pace (a few requests per
  minute). No bulk downloading or scraping; stop using a site that blocks you
  and log it.
- Cite what you actually consulted (database index vs. image of the record).
- Spend at most ~10 minutes per unit. Negative results are results: log them.
- Never invent a citation, URL, date or record. If you didn't find it, say so.

## Output (one object per unit)

```json
{
  "unit_id": "u0001",
  "person_id": "p_...",
  "searches": [
    {"source": "PANB marriages index", "query": "Glenwood Mills, Northumberland",
     "url": "https://...", "result": "found" | "not_found" | "blocked", "note": "..."}
  ],
  "findings": [
    {"rel_id": "r_..." | null,
     "fact": "spouse" | "parent" | "sibling" | "birth" | "death" | "marriage" | "maiden_name" | "other",
     "verdict": "supports" | "contradicts" | "new",
     "summary": "Marriage of Glenwood Mills and Evelyn J. ___ , 1952, Chatham",
     "citation": "Evidence Explained style full citation",
     "url": "https://..." | null,
     "source_class": "original" | "derivative" | "authored",
     "information": "primary" | "secondary" | "undetermined",
     "evidence": "direct" | "indirect" | "negative"}
  ],
  "conclusions": [
    {"rel_id": "r_...", "proof_level": "proven" | "probable" | "possible" | "unproven" | "disproven",
     "argument": "Two or three sentences: the evidence, its weight, any conflict and how it resolves."}
  ]
}
```

`rel_id` must be one of the unit's relationships (or null for a new fact).
Give a conclusion for every relationship you found evidence about; leave the
others out (they keep their current level).

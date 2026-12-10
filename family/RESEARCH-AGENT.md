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

## Sources, in this order (the plan's strategy)

1. **FamilySearch Wiki** pages for New Brunswick / Northumberland County —
   to find the right record sets; don't re-read them for every unit.
2. **Provincial Archives of New Brunswick (PANB)** "Vital Statistics from
   Government Records" online index — births, marriages, deaths within the
   publicly released years. Marriage registrations are the best evidence for
   spouse links and maiden names; birth registrations for parents.
3. **1921 / 1931 Census of Canada** (Library and Archives Canada name search)
   — households for people born before 1931: parents and siblings.
4. **Cemetery memorials** (public memorial sites) — gravestone dates and
   family plots. Look up individual memorials only.
5. Web search for the person's name with "Miramichi" / the community, to find
   older obituaries of their parents or spouse (pre-2005) — cite the
   newspaper or funeral home page.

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

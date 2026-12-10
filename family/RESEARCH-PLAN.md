# Family History Research Plan: Miramichi Memorials family tree

**Date Created:** 2026-12-10
**Method:** `family-history-planning` skill v1.0.6 (Genealogical Proof Standard)
**Project ID:** MM-TREE-1

---

## Project Objective

**Primary Research Question:**
Which relationships in the automatically built Miramichi family tree are
supported by evidence, at what proof level, and which are wrong? Upgrade,
correct or remove each connection on the strength of cited evidence.

---

## Target Individuals

**Primary subjects:** the 8,645 people with their own obituary in the archive
(deaths 2005–2026, Northumberland County, New Brunswick, mostly Miramichi:
Chatham, Newcastle, Douglastown, Nelson, Loggieville, Bay du Vin, Blackville,
Renous, Upper Miramichi).

**Related individuals:** 115,355 relatives named in those obituaries
(parents, spouses, siblings, children, grandchildren, in-laws).

**FAN context:** the same families recur across funeral homes (Jardine,
Adams, Northumberland, Miramichi Valley) and parishes; 34,788 people appear in
two or more obituaries.

---

## Current Knowledge Summary

**What we know (source: the obituaries themselves):**
- 300,875 relationships: 244,518 "confirmed" (score ≥ 0.85) and 56,357
  "possible" (0.5–0.85). 10,650 uncertain identity matches were judged.
- Structural checks pass: nobody has more than two birth parents, no parent
  is born after their child, 1 parent died over a year before a child's birth.

**What we don't know / known problems:**
- 46,920 parent links are only "possible": mostly grandchildren attached to a
  child by surname alone ("grandchildren Amy and Ben"), not by the text.
- 179 people have 3 or more current (not former) spouses — likely bad merges.
- Self-links: people shown as their own sibling (nickname not merged, e.g.
  Glenwood "Glen" Mills) — resolver fix in progress (item i8).
- Birth dates for only 3,429 people; 283 born before 1925.
- No relationship carries a citation, an evidence type (direct/indirect) or a
  GPS proof level; "confirmed/possible" is a model score, not a proof level.

**Sources already consulted:** 8,686 obituaries (funeral home websites: Jardine
via MCG Media, Adams via MCG + adamsfh.ca, Northumberland via Tukios, Miramichi
Valley via Tribute Center). These are *authored* sources written by family
informants shortly after death: **primary information** for the death and
surviving family, **secondary information** for births, parents' details and
older events.

---

## Research Questions

1. For each relationship, does an obituary state it directly ("son John"),
   or is it inferred (shared parents, surname grouping, cross-notice merge)?
   → evidence type + citation for all 300,875 links.
2. Which links conflict with other evidence (3+ current spouses, chronology,
   sex/role mismatch, self-links, two people merged into one)? Resolve each
   with a written conclusion.
3. For deceased people, do independent records (NB vital statistics, 1921/1931
   census, cemetery records) corroborate or contradict their parents, spouse
   and birth/death details?
4. Which "possible" parent links (grandchild-by-surname) can be proven or
   disproven from another obituary in the archive (the grandchild's parent's
   own notice, a sibling's notice) — the FAN approach within our own corpus?
5. What proof level does each displayed relationship deserve: proven,
   probable, possible, unproven, disproven?

---

## Time Period and Geographic Area

**Time Period:** births c. 1900–2020; marriages c. 1920–2020; deaths
2005–2026 (subjects) and earlier (predeceased relatives).

**Geographic Area:** Northumberland County, New Brunswick (Miramichi and its
parishes); secondarily Kent and Gloucester counties and out-migration
(Moncton, Ontario, Alberta).

---

## Record Sources to Search

Guides (start here, per skill): FamilySearch Wiki
[New Brunswick](https://www.familysearch.org/en/wiki/New_Brunswick,_Canada_Genealogy),
[Northumberland County](https://www.familysearch.org/en/wiki/Northumberland_County,_New_Brunswick_Genealogy);
LDSgenealogy.com New Brunswick pages.

**Vital records:** Provincial Archives of New Brunswick (PANB), "Vital
Statistics from Government Records" online index (births, marriages, deaths;
public only after legal closure periods — verify exact coverage before use).
Marriage registrations name both spouses (maiden name) and often parents:
direct evidence for spouse links and women's maiden names.

**Census records:** 1921 and 1931 Census of Canada (Library and Archives
Canada, free name index): households give indirect evidence of parent/child
and sibling groups for people born before 1931.

**Cemetery records:** cemetery and burial data we already hold
(`burials`, 5,077 linked to 354 cemeteries); public memorial sites for
gravestone dates and family plots (manual lookup only — no scraping).

**Newspapers:** our own archive (8,686 obituaries) as the FAN source:
siblings' and parents' notices corroborate each other.

**Church records:** parish registers (Catholic diocese of Bathurst, Anglican
diocese of Fredericton) — usually not online; note as offline sources only.

---

## Research Strategy

**Phase A — Evidence audit of the existing tree (no web, whole tree).**
- Classify every relationship: *direct* (stated in an obituary's text, cite
  obituary id + wording) or *indirect* (inferred: shared parents, surname
  grouping, cross-notice identity merge), with every supporting citation.
- Assign GPS proof levels by rule: proven = direct evidence in ≥2 independent
  notices, or direct + reciprocal; probable = direct in one notice, no
  conflict; possible = indirect only; unproven/disproven after conflict review.
- Run conflict rules (3+ current spouses, sex/role mismatch, chronology,
  self-links, one person with two different sets of parents) and send each
  conflict to judging agents, who write a short proof argument using the
  skill's evidence-evaluation framework.
- FAN pass over our own corpus for the 46,920 surname-only grandchild links:
  look for the intermediate child's own notice, the grandchild's notice, or
  siblings' notices that name the grandchild's parent.

**Phase B — External corroboration pilot (deceased people only).**
- 25 families chosen for value: subjects with conflicts or "possible" parent
  or spouse links, born before 1925 or married before ~1974 (inside public
  record windows).
- Agents follow this plan only: PANB index → 1921/1931 census → cemetery
  memorials; log every search including negative results (research-log
  template), cite every finding (citation templates), evaluate it
  (original/derivative, primary/secondary, direct/indirect).
- Respect each site's terms: search interfaces at human pace, no bulk
  scraping; no searches about living people.

**Phase C — Scale external research** to the prioritized list if the pilot
yields enough corrections per hour to justify it.

---

## Success Criteria

- Every displayed relationship has ≥1 citation, an evidence type and a proof
  level; the person page shows them ("Proven — stated in 2 notices").
- All 179 multi-spouse cases and every self-link resolved with a written
  conclusion.
- Pilot report: per family, links upgraded / downgraded / disproven, sources
  used, time spent, negative results.

---

## Next Actions

1. Add evidence storage: `relationship_evidence` (relationship, obituary or
   external source, citation, information type, evidence type) and a
   `proof_level` on each relationship (migration 0005).
2. Extend the resolver to emit evidence rows and proof levels (Phase A rules).
3. Build the conflict report and queue conflicts for judging agents with the
   skill's evidence-evaluation instructions.
4. Run the within-corpus FAN pass for surname-only grandchild links.
5. Verify PANB and LAC census coverage and terms of use; write the external
   research brief for agents (plan + log + citation templates).
6. Pick the 25 pilot families and run Phase B; review the research logs.
7. Show proof levels and citations on person pages.

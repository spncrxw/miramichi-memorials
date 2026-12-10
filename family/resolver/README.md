# Family-tree resolver

Turns the per-obituary extractions (`family/work/out/*.json`, see
`family/EXTRACTION.md`) into one person graph: `people`, `person_obituaries`,
`relationships` and `obituary_extractions` (`migrations/0003_family_tree.sql`).

```sh
bun family/resolver/export.ts      # once, and whenever obituaries are added/removed:
                                   # read-only SELECT from production D1 -> data/obituaries.json
bun family/resolver/index.ts       # -> family/work/resolved.sql, resolve-report.md,
                                   #    adjudicate/queue/*.jsonl, adjudicate/log/merges.jsonl
bash family/resolver/verify.sh     # load into scratch SQLite + integrity checks
```

A run takes seconds and is deterministic: the same inputs give the same file
(`updated_at` is the newest extraction file's mtime, not the clock). It runs on
whatever extraction files exist, so re-run it as more arrive.

`resolved.sql` is a full replacement (DELETE, then multi-row INSERTs, no
BEGIN/COMMIT, every statement < 100 KB), for
`wrangler d1 execute <db> --file family/work/resolved.sql`. Re-export first if
obituaries may have been deleted since the last export: every row references
`obituaries(id)`.

## Files

| file | role |
|---|---|
| `index.ts` | pipeline: load → merge → people → edges → SQL, queue, report |
| `load.ts` | inputs: export, shard texts, extractions (light validation), decisions |
| `model.ts` | nodes: one per obituary subject, one per relative mention |
| `names.ts` | folding, surname keys (Mc = Mac, St = Saint), nickname groups, name parsing |
| `relations.ts` | relation inverses, composition ("sibling of my parent"), via_ref edge rules |
| `score.ts` | merge candidates and their scores |
| `clusters.ts` | union-find with merge constraints |
| `graph.ts` | edges per obituary, combination, sibling inference, integrity |
| `adjudicate.ts` | the ambiguity queue (`family/ADJUDICATION.md`) |
| `adjudicate_claim.py`, `adjudicate_validate.py` | for adjudicating agents |
| `report.ts`, `sql.ts`, `util.ts`, `export.ts`, `verify.sh` | |

## Method

**Nodes.** Every obituary in the export gives a subject node: from its
extraction if there is one, else from the obituaries table (name parsed for
title, nickname, trailing maiden name; dates from `passing_date`/`birth_date`).
Every relative in an extraction is a mention node (`<obituary>#r3`). Each node
carries death-date bounds: a subject's death date; "predeceased" means dead by
that notice's date; "survived by" means alive at it.

**Merging** is greedy by score over a union-find, in phases:

1. *Duplicate subjects* (same funeral home twice, or two homes): name, death
   date (≤ 3 days strong, > 45 days impossible), posting dates, birth date,
   3-word-shingle text similarity, relatives in common.
2. *Mention → subject*: a relative is the subject of another obituary.
   Candidates come from a (surname or maiden name) × (given name, nickname group
   or initial) index. Hard filters: sex, given and surname compatibility, ages
   that fit the relation. Score terms: name parts (first, middle, maiden,
   nickname), date consistency, place (Miramichi-area matches count little,
   other places more), **corroboration** (reciprocity: B's own notice names A's
   subject in the inverse relation, +3; shared relatives in the implied
   relation, +1.2 each; different parents or spouse, −2.5; a notice that names
   many relatives but not the expected one, −0.8), and **commonness**: −ln(number
   of subjects that fit) and −0.35·ln(notices naming the name / 4). Without
   evidence beyond name, dates and age, a score is capped at 0.84, so it is
   never merged automatically. A survivor/predeceased flag that contradicts the
   dates costs −3 instead of ruling the match out (extraction slips such as
   "husband of the Clara" happen). If the merge is taken, that flag's date bound
   is dropped.
   **Loose names.** A relative named in a sibling's or parent's notice by a
   short or differently spelled form of their name (Glen / Glenn for Glenwood,
   Rita for Reta, Isabella for Alice Isabelle, "Rickey" for Ricky) is found
   through loose index keys (3-letter stem, consonant skeleton, vowel pattern;
   `looseKeys`/`looseMatch` in `names.ts`), and so is a full sibling named
   without a surname ("sisters Beatrice and Lois"), who is given the subject's
   birth surname. Such a candidate counts only for a sibling, parent, child or
   spouse, and only when the context agrees: B's notice names A's subject in
   the inverse relation, or both notices name the same parent and neither names
   a parent differently; and the dates fit (no relaxed flag). For every
   candidate, B's own notice is checked for a **better explanation**: if A's
   relative is not B, they are (reciprocal relation ∘ their relation) of B,
   e.g. B's sibling, and if B's notice names such a person whose name fits at
   least as well, −3; if it fits better, the candidate is dropped ("brother
   Herbie" when Bert's own notice lists a brother Herbie). Shared relatives say
   that someone belongs to B's family, not which member they are.
3. *Mention ↔ mention*, iterated to a fixpoint: once two obituaries are linked
   (their subjects are siblings, spouses, the same person, …), relatives in
   them whose relations compose consistently (my sibling's parent = my parent)
   and whose names agree are merged. The prior depends on how tight the link is
   (duplicates > spouses > parent/child/siblings > other). Spouses agreeing is a
   bonus; several people on one side fitting is a penalty.
4. *Couples*: a couple named with the same relation in two notices ("son of the
   late Fred and Ida (Doucet) LeBlanc") merges both people together, scaled down
   by how many notices name a couple like that.

Constraints checked on every merge: at most one node per obituary in a person,
no two obituary subjects (except phase 1), same sex, and death-date bounds that
overlap (7 days slack).

Scores are sums of log-odds terms through a sigmoid, ≥ 0.85 merges, and
0.4–0.85 goes to the adjudication queue when the merge would add a link.
Mention → subject candidates whose other obituary has text but no extraction
yet are deferred, not queued: corroboration will decide them once it is
extracted. Every term is kept as evidence (`adjudicate/log/merges.jsonl`, queue
items, report).

**Edges.** Per obituary, between nodes: spouse/partner/former (0.95/0.9,
qualifier partner/former); parent and child (0.95, step/adoptive/foster kept);
siblings (0.95, half/step); `spouse_ref` couples (0.9); `via_ref` chains
(grandchild through a child, niece through a sibling, grandparent through a
parent, cousin through an aunt, …, 0.85–0.9, table in `relations.ts`);
parent-in-law → parent of the subject's only spouse (0.85, 0.7 if there are
several); child-in-law without `spouse_ref` → spouse of the only child (0.7). Weaker
inferences, which become "possible" unless another notice confirms them: the
subject's only spouse as the children's other parent (0.7, 0.6 with
step-children, 0.55 for partner/former), the subject's parents as parents of
the listed full siblings (0.8), a child's spouse as their children's parent
(0.65). Co-listed full siblings are siblings (0.85).

Each edge's confidence from one obituary is multiplied by both endpoints'
membership (the score of the merge that placed that node in the person; 1 for
the person's own obituary). Support from different obituaries combines by
noisy-OR; the evidence is the list of those obituary ids. An explicit
qualifier beats silence. Then **siblings are inferred** between children of
the same parent (product of the two parent edges × 0.95, noisy-OR over shared
parents; "half" when each has a different confident other parent).

**One person under two records.** Before the integrity pass, sibling and
parent edges are dropped between two people the family context identifies as
one person although their records were not merged (`sameByContext` in
`graph.ts`): a relative named as a sibling (child, parent) of a notice's
subject S, and someone whose own notice names S in the inverse relation but
who is not named in that notice, when the names fit (loosely), sex and dates
agree, the two never appear in one notice, the notices do not name different
parents, that person's notice names no one else who fits, only one such person
exists, and no adjudication said "different". A person is never their own
sibling or parent.

**Integrity.** Of contradictory edges on one pair (two types, or parent both
ways), keep the strongest. Keep the two strongest natural parents. Break parent
cycles at their weakest edge. Drop edges < 0.5. Status is `confirmed` at ≥ 0.85
(after rounding to 2 decimals), else `possible`.

**People.** Fields come from the person's own obituary first, then from the
newest notices that mention them; the fullest given names; nicknames merged.
`obituary_id` is their subject notice with the most text. `is_deceased`: 1 if
they have an obituary or any notice says predeceased; 0 only if a notice within
ten years of the newest notice names them as a survivor; otherwise NULL.

## Stable person ids

`id = "p_" + base32(sha256(anchor))[0:16]` (lowercase RFC 4648 alphabet, 80 bits), where
the anchor is

- `subject:<obituary id>` for anyone with their own obituary: the smallest
  obituary id among their duplicate notices, or
- `mention:<obituary id>#<ref>` otherwise: the earliest notice naming them
  (by death date, then id), and its ref.

So a person with an obituary keeps their id across runs, and so does everyone
else, unless a later run merges them into a person with an obituary or an
earlier-anchored mention. That happens only when new evidence links two records
that are one person. Going from 12 to 26 extraction shards changed 0.8% of ids
this way. A re-extraction that renumbers an obituary's refs changes the ids
anchored on them. A collision aborts the run.

## Adjudication

Queue items (`family/work/adjudicate/queue/aNNNN.jsonl`, 50 per shard) carry a
stable id (`m_` + hash of the two node keys), both records with their
obituary context, and the evidence. Agents follow `family/ADJUDICATION.md`
and write `adjudicate/out/aNNNN.json`. On each run the resolver reads every decision.
`same` merges, if the constraints allow, with score max(own, confidence, 0.86).
`different` and `unsure` block the merge and are never requeued. The queue is
rebuilt each run from undecided candidates. Items in claimed shards are left
out. A claim with no output after 3 hours counts as abandoned and is requeued.

## Testing id stability

`RESOLVER_EXTRACTIONS_DIR=<dir>` reads extractions from another directory
(e.g. a subset of `out/`), for comparing runs. `RESOLVER_OUT_DIR=<dir>` writes
`resolved.sql`, the report, the queue and the merge log there instead of
`family/work` (decisions are still read from `family/work/adjudicate`), so an
experiment does not rewrite the live adjudication queue;
`RESOLVER_OUT_DIR=<dir> bash family/resolver/verify.sh` checks that output.

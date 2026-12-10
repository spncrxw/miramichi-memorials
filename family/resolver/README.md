# Family-tree resolver

Turns the per-obituary extractions (`family/work/out/*.json`, see
`family/EXTRACTION.md`) into one person graph: `people`, `person_obituaries`,
`relationships` and `obituary_extractions` (`migrations/0003_family_tree.sql`).

```sh
bun family/resolver/export.ts      # once, and whenever obituaries are added/removed:
                                   # read-only SELECT from production D1 -> data/obituaries.json
bun family/resolver/index.ts       # -> family/work/resolved.sql, resolve-report.md, evidence-report.md,
                                   #    adjudicate/queue/*.jsonl, adjudicate/log/merges.jsonl,
                                   #    conflicts/queue/*.jsonl
bash family/resolver/verify.sh     # load into scratch SQLite + integrity checks
```

A run takes seconds and is deterministic: the same inputs give the same file
(`updated_at` is the newest extraction file's mtime, not the clock). It runs on
whatever extraction files exist, so re-run it as more arrive.

`resolved.sql` needs migration 0005 (`rel_id`, `proof_level`,
`proof_argument`, `relationship_evidence`) applied first. It is a full
replacement (DELETE, then multi-row INSERTs, no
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
| `evidence.ts` | rel ids, citations, evidence rows, proof-level rules, the FAN pass |
| `text.ts` | quotes from the notice text; does the text tie a grandchild to its parent? |
| `conflicts.ts` | conflict rules, the judging queue (`family/CONFLICTS.md`), judges' decisions |
| `external.ts` | research agents' results and the NBGS wedding matcher's output |
| `evidence_report.ts` | `evidence-report.md` |
| `conflicts_validate.py` | for judging agents |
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

## Evidence and proof levels

Phase A of `family/RESEARCH-PLAN.md`; schema in
`migrations/0005_relationship_evidence.sql`. Every relationship gets
`rel_id` = `'r_'` + first 16 hex of sha256(`"<person_a>|<person_b>|<type>"`)
(`family/research_units.py` uses the same rule), evidence rows and a proof
level.

**Evidence rows.** One `obituary` row per notice that supports the
relationship (`added_by 'resolver'`), with the notice's own words (`quote`,
found in the text around the names; `[as extracted] …` when the names can't be
found), a citation (funeral home, subject, death and posting dates, our
obituary page) and the page URL. Obituaries are *authored* sources; the
information is *secondary* when the statement concerns the older generation
(the subject's parents, grandparents, aunts and uncles, parents-in-law),
otherwise *primary*. The row is **direct** when the notice states that relation
between those two people: the subject and a relative ("son John"), a
`spouse_ref` couple ("son John (Mary)"), an in-law convention (parent-in-law of
the only spouse; in-law `via_ref` chains), or a descent `via_ref` that the text
ties to the parent ("Valerie (Tom) and their daughters Katie and Emma",
"Braedon (Tracey and Joel)": `viaTied` in `text.ts`). It is **indirect** when
the resolver inferred it: a `via_ref` grandchild, niece or great-grandchild
grouped by surname alone, the subject's only spouse as the children's other
parent, the subject's parents as the siblings' parents, co-listed siblings, a
child's spouse as the grandchildren's parent, and siblings inferred across
notices from a shared parent (one row per notice that gave a parent link).

**Rule levels.** Independent sources: notices about one person (duplicates)
count once; an external record counts by its citation.
- *proven*: direct evidence in 2+ independent sources, or direct evidence and
  reciprocity (each person's own notice bears on the link), or 2+ independent
  sources with direct or **strong indirect** evidence;
- *probable*: direct or strong indirect evidence in one source;
- *possible*: weak indirect evidence only (surname grouping, the only spouse
  as the other parent, a child's spouse as the grandchildren's parent,
  siblings inferred across notices from one shared parent).

Strong indirect evidence (`STRONG_BASIS` in `graph.ts`): siblings named
together in one notice (`co-siblings`), two children of one parent named
together in one notice (`co-children`), and the subject's stated parents as
the parents of the full siblings listed in the same notice
(`parents-of-siblings`; never for half or step siblings). A different parent
named elsewhere makes it a conflict (*unproven*), as for any link. When strong
indirect evidence carries the level, the resolver writes the argument
("Probable by correlation: notice mcg-54175 names them together as
siblings. No conflicting evidence.").
- *unproven*: the relationship is at stake in an open conflict, or a source
  contradicts it;
- *disproven*: contradicted. Kept in `relationships` (with its evidence and an
  argument) but never displayed; `verify.sh` applies the structural checks to
  the other levels only.

**Order of a run.** Edges are combined per person pair, then:
1. *FAN pass* (`fanPass`) on parent links whose only support is a surname
   grouping: the parent's own notice (names this child, loosely matched? →
   direct evidence, *upgraded*; names other children only → negative evidence,
   *disproven*), the child's own notice (names this parent? → upgraded; names
   another parent of that sex → disproven), and the child's siblings' notices
   (name this parent → indirect corroboration, *probable*; name another →
   conflict). Mixed results go to the judges.
2. Relationships judged or researched *disproven* leave the structure.
3. Sibling inference; one person under two records (self-links): those edges
   are *disproven* by rule with an argument.
4. Integrity, where a decided level outranks direct evidence, which outranks
   the model's confidence. A third natural parent that was only inferred,
   against two parents stated directly, is *disproven* by rule; any other
   person with 3+ natural parents is a conflict.
5. Conflict rules on the final tree (`detectConflicts`): 3+ current spouses,
   two natural parents of one sex, a relation word against the person's sex
   ("son" for a woman), chronology (parent under 12 or over 55/75 at the birth,
   child born after the parent's death), and any external record that
   contradicts a link. Every relationship at stake is *unproven* until judged.
6. Judges' decisions (`conflicts/out/*.json`, `family/CONFLICTS.md`) set the
   level and argument of each relationship they cover; a `duplicate_of`
   conclusion hides a duplicate record's link and is listed as a merge hint.
   Judges may add obituary evidence rows (`added_by 'judge agent'`).
7. External research (`research/out`, `research/pilot-*/out`,
   `nbgs/wedding_evidence.json`, `nbgs/wedding_conflicts.json`): findings
   become evidence rows (`added_by 'research agent'`; NBGS weddings as
   `vital_record`, others by their citation) and count as independent sources
   in the rules, so a marriage record plus an obituary statement is *proven*.
   A conclusion replaces the level when it is stronger, or when it is weaker
   and the unit found contradicting evidence. A judge's decision on the same
   relationship wins. `nbgs/wedding_duplicate_couples.json` is listed in the
   report as merge hints; nothing merges them.

The conflict queue lives in `family/work/conflicts/` (`RESOLVER_CONFLICTS_DIR`
overrides it), whatever `RESOLVER_OUT_DIR` says, so agents always find it:
`queue/cNNNN.jsonl`, 20 items per shard, kinds interleaved; claims with
`python3 -I family/claim.py <agent> conflicts`. Item ids hash the kind, focus
person and relationships at stake; an item is not requeued once it has a
decision, or once every relationship in it has one. `evidence-report.md`
counts levels after each step, evidence by source and type, conflicts, the
FAN pass, research ingested, and 20 random relationships per level.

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

## Diffing a build

`bash family/resolver/diff.sh <before.db> <after.db>` compares two databases
made by `verify.sh`: per table, rows added and removed (ignoring `id`,
`added_at`, `updated_at`), `proof_level` transitions by `rel_id` (counts plus up
to 20 examples with names), and totals. A relationship whose proof level
changed appears as one add and one remove in the `relationships` table; the
"changed in place" line counts it once. It is read-only and always exits 0; the
caller decides what to do with the answer.

`bash family/resolver/verify.sh --keep` leaves the verified build at
`family/work/evidence/last-verified.db` and moves the previous one to
`last-verified.prev.db`, so the next run's "before" needs no rebuild. A gated
import script runs, before it imports anything:

```bash
bun family/resolver/index.ts
bash family/resolver/verify.sh --keep || exit 1      # integrity gate
bash family/resolver/diff.sh family/work/evidence/last-verified.prev.db \
                             family/work/evidence/last-verified.db | tee diff.txt
# stop for review if diff.txt shows unexpected removals or proof_level moves
# (e.g. anything leaving 'proven'); only then import resolved.sql.
```

Run `--keep` once per candidate import: each run rotates the previous file, so
two runs without an import in between make "before" the unimported build.

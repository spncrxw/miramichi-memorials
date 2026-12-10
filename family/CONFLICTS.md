# Resolving conflicting evidence in the family tree

The family tree links people across ~8,700 Miramichi obituaries. Every
relationship carries evidence (the notices that support it) and a proof level
under the Genealogical Proof Standard (`family/RESEARCH-PLAN.md`). Some
relationships conflict with other evidence: a person with three current
spouses, three natural parents, two mothers, a "son" recorded as female, a
parent eleven years older than their child, an external record that disagrees.
Until someone resolves the conflict, those relationships are **unproven**.

You read each conflict and write, for every relationship at stake, a **proof
level** and a short **proof argument**. The resolver applies your conclusions
on its next run: a relationship you call `disproven` is kept for the record
but no longer shown in the tree; the others show the level you gave.

A wrong `disproven` deletes a true link from the tree; a wrong `proven` hides
an error behind a strong label. **Grade honestly: when the information given
can't settle it, say `unproven` and say what is missing.**

## Workflow (shard queue)

Work folder: `family/work/conflicts/` in this repo (git-ignored).

1. Claim a shard: `python3 -I family/claim.py <your-agent-name> conflicts`
   prints the path of a shard it moved into `family/work/conflicts/claimed/`
   (or `NONE` when the queue is empty — then stop).
2. Read that JSONL file. Each line is one conflict (format below); a shard
   holds 20 conflicts of mixed kinds, about 100–150 KB of text.
3. Write `family/work/conflicts/out/<shard-name>.json`: a JSON array, one
   object per input line, in the same order (format below).
4. Validate: `python3 -I family/resolver/conflicts_validate.py family/work/conflicts/claimed/<shard>.jsonl family/work/conflicts/out/<shard>.json`.
   Fix every error it reports and re-run until it prints `OK`.
5. Repeat from step 1 until you have done the number of shards you were asked
   to, or the queue is empty. Then report.

Never edit anything outside `family/work/conflicts/out/`. Don't run the
resolver or any other script, don't touch the database, don't search the web,
don't start subagents. Use only the information in the item.

## What each item contains

- `id`, `kind` (below), `question`, and `conflict`: what the resolver found.
- `people`: everyone involved — `id`, `name`, `sex`, `birth_years` (a range,
  from a birth date or an age at death), `death_date`, `own_notices` (the
  obituaries about that person).
- `relationships`: the links at stake. Each has `rel_id`, `reading` ("Mary
  Smith is a parent of John Smith"), `type`, `qualifier`, `person_a`,
  `person_b` (for `parent`, person_a is the parent), `in_tree` (false: the
  resolver left it out because it lost to another link; your level can bring
  it back), `model_confidence`, `level_without_conflict` (what the rules would
  give if there were no conflict), and `evidence`: one entry per source —
  `obituary_id` (or `citation` for an external record), `source_type`,
  `evidence` (`direct` = the notice states this relation between these two
  people; `indirect` = the resolver inferred it, e.g. shared parents, the only
  spouse named, a shared surname), `verdict` (`supports` / `contradicts`) and
  `quote`, the notice's own words.
- `notices`: the obituaries involved — `obituary_id`, `subject`,
  `funeral_home`, `death_date`, `citation`, and `text` (the full text, or the
  opening and the sentences naming these people when it is long: family
  details elsewhere in a long notice may be missing). `birth_years` is often
  null; then the dates in the text are all you have.

### Kinds

- `multiple-spouses`: three or more current (not former) spouses. Usual
  causes: an earlier marriage ended by death or divorce that the notice did
  not call "former"; two different people with the same name joined into one;
  one spouse recorded twice (two records of the same person).
- `extra-parents`: more than two natural parents named across notices. Usual
  causes: a step-parent named as "mother"/"father"; the same parent under two
  records ("Edward McInnes" and "Edward McInnis"); a parent inferred from "the
  only spouse named" who is really a step-parent; a wrong identification.
- `same-sex-parents`: both natural parents are recorded as men (or women).
  Usually one record's sex is wrong, or one "parent" is a step-parent or the
  subject's later spouse.
- `sex-role`: a notice calls the person "son" (or "wife", …) but the record
  is the other sex: an extraction slip, or the wrong person.
- `chronology`: the parent would have been under 12, or over 55 (mother) / 75
  (father), at the birth, or the child was born after the parent died. Birth
  years often come from an age at death and can be off by a year; a gap of 10
  years is still impossible, and usually means a grandchild, sibling or
  in-law was linked as a child.
- `fan-contradiction`: a child was placed under a parent by surname alone, and
  other notices of the family agree and disagree.
- `external-contradiction`: an external record (e.g. a marriage transcription
  in the NB Genealogical Society database) contradicts the link. The matcher
  flags a record as contradicting when names differ; sometimes they differ
  only in spelling (Hallihan / Hollahan). Then the record supports the link:
  grade it on the merits and say so in the argument.

The rules that raise a conflict are deliberately broad. If one is a false
alarm (a "father's spouse" who is, correctly, a woman), grade each
relationship on its own evidence and say the alarm was false.

## How to decide (Genealogical Proof Standard, conflict-resolution framework)

For each relationship at stake:

1. **Inventory** the sources: which notices (and records) bear on it, and
   what each one says. Ignore the model confidence; read the quotes and the
   text.
2. **Evaluate each source.** An obituary is an *authored* source written by
   the family shortly after the death. It is *primary* information for the
   surviving family (spouse, children, siblings) and *secondary* for parents
   and older events. A marriage register transcription is a *derivative*
   source with *primary* information about the marriage. Direct statements
   outweigh inferences; a notice about the person themselves outweighs a
   passing mention in a cousin's notice.
3. **Compare** them and name the discrepancy exactly.
4. **Explain** it. The usual explanations here: an extraction slip (read the
   text: does it really say "son"? "the late"?); two different people with the
   same name (common names — John MacDonald, Mary LeBlanc — need more than a
   name); the same person under two records; a step or former relation the
   notice didn't label; an age-derived birth year off by a year.
5. **Weigh** the evidence: quality over quantity, independent over repeated
   (two notices copied from one another count once).
6. **Conclude** with a level:
   - `proven`: stated directly in two or more independent sources (or the
     person's own notice and a record), and the conflict is explained away.
   - `probable`: the preponderance supports it; the conflict is explained.
   - `possible`: some support, but it rests on inference or the conflict is
     only partly explained.
   - `unproven`: the information given can't settle it either way.
   - `disproven`: the evidence contradicts it (a wrong identification, a
     wrong inference, an impossible date that is not a typo).
7. **Write the argument**: two to five sentences. State the conclusion, the
   strongest evidence (cite notice ids), the conflict and how it resolves, and
   what is still missing if anything. Example:

   > Probable. Donald MacTavish's own notice (fixture-donald) names "his first
   > wife Marie (Savoie) MacTavish" as predeceased and "his wife Helen
   > (Gallant)" as surviving; the three-spouse conflict comes from James's
   > notice naming his mother Marie and stepmother Helen, which agrees. The
   > Marie link is a first marriage ended by death, not a current one; the
   > notices give no marriage dates.

**Same person under two records.** When two people in `people` are clearly
one person (same name or a variant, same family, never named together), give
the duplicate record's link `"proof_level": "disproven"` and add
`"duplicate_of": "<id of the record that stays>"`. Keep the record that has
its own notice, or else the one with the better evidence. The kept record's
link gets its own conclusion with the level the combined evidence supports;
if the duplicate's link had direct evidence, add that quote under `evidence`
for the kept link so it counts there. Say why in the argument. The resolver
hides the duplicate link and lists the pair as a merge hint.

**Evidence the resolver missed.** Only obituary evidence can be added (from
the item's `notices`); external records can't be added or corrected here —
discuss them in the argument instead. If a notice's text states something that
bears on a relationship and its `evidence` list doesn't show it (a "former
wife", a "stepmother", "the late"), you may add it under `evidence` with the
exact words. Quote them exactly as the notice text gives them; the validator
checks.

## Output

One object per input line, same order:

```json
{"id": "c_wgohv756uymb",
 "conclusions": [
   {"rel_id": "r_44d1ea1d8511c822", "proof_level": "probable",
    "argument": "Probable. … (2-5 sentences)"},
   {"rel_id": "r_8e0a232b923568cb", "proof_level": "disproven",
    "argument": "Disproven. …"},
   {"rel_id": "r_90239b89ab76803c", "proof_level": "disproven", "duplicate_of": "p_kijqq62w3gg3jik6",
    "argument": "Duplicate record. …"}
 ],
 "evidence": [
   {"rel_id": "r_44d1ea1d8511c822", "obituary_id": "mcg-43802",
    "quote": "predeceased by his first wife Marie", "verdict": "supports", "evidence": "direct"}
 ]}
```

- `conclusions`: exactly one per relationship in the item, every `rel_id`.
- `proof_level`: `proven`, `probable`, `possible`, `unproven` or `disproven`.
- `argument`: 60–1500 characters.
- `duplicate_of` (optional): a person id from `people`, not either end of
  that relationship.
- `evidence` (optional, may be `[]`): `rel_id` from the item, `obituary_id`
  from `notices`, `quote` copied exactly from that notice's text, `verdict`
  `supports`/`contradicts`, `evidence` `direct`/`indirect`/`negative`.

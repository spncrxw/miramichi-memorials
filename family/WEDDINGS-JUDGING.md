# Judging uncertain wedding matches

`family/nbgs_match.py` matches couples in the family tree to wedding records
transcribed by the NB Genealogical Society, Miramichi Branch (groom, bride and
maiden surname, wedding date). When the code can't tell whether a record is
this couple's wedding, it writes the couple to a queue. You read each couple
and its candidate records, and decide: **match** (one record is their
wedding), **conflict** (one record is their wedding, but it disagrees with the
tree), **no_match**, or **unsure**. The matcher applies your decisions on its
next run: a match becomes cited evidence for the relationship (and often the
wife's maiden name).

A wrong "match" puts a false citation and possibly a wrong maiden name on a
family's page. A wrong "no_match" only leaves a citation out. **When in doubt,
answer "no_match" or "unsure".**

## Workflow (shard queue)

Work folder: `family/work/nbgs/wedding_ambiguous/` in this repo (git-ignored).

1. Claim a shard: `python3 -I family/claim.py <your-agent-name> nbgs/wedding_ambiguous`
   prints the path of a shard it moved into `.../wedding_ambiguous/claimed/`
   (or `NONE` when the queue is empty — then stop).
2. Read that JSONL file. Each line is one couple (format below).
3. Write `family/work/nbgs/wedding_ambiguous/out/<shard-name>.json`: a JSON
   array, one object per input line, in the same order, every `id` present:
   ```json
   {"id": "w_0054661a79362c89", "decision": "match", "record_id": "00003707",
    "confidence": 0.8,
    "reason": "Only Bill Stewart wedding in the database; bride Ruby; 1937 fits Ruby's birth in 1921 and her obituary says wife of the late William Stewart."}
   ```
   - `decision`: `"match"`, `"conflict"`, `"no_match"` or `"unsure"`.
   - `record_id`: the candidate's `record_id` for match and conflict (any of
     its `duplicate_record_ids` is also accepted); `null` otherwise.
   - `confidence`: 0–1. Matches and conflicts below 0.7 are not applied.
   - `reason`: one or two sentences naming the facts you used. For a
     conflict, say what disagrees and the likeliest explanation.
4. Validate: `python3 -I family/weddings_validate.py family/work/nbgs/wedding_ambiguous/claimed/<shard>.jsonl family/work/nbgs/wedding_ambiguous/out/<shard>.json`.
   Fix every error it reports and re-run until it prints `OK`.
5. Repeat from step 1 until you have done the number of shards you were asked
   to, or the queue is empty. Then report.

Never edit anything outside `family/work/nbgs/wedding_ambiguous/out/`. Don't
run the matcher or any other script, don't query the NBGS site, don't touch
the database, don't start subagents.

## What each couple contains

- `reason`: why the code couldn't decide:
  - *common groom name and no maiden name to confirm*: the names fit, but the
    record has no bride surname (`Ruby __`) or the tree has no maiden name to
    compare, and the groom's name isn't rare enough to trust alone.
  - *a given name fits only loosely*: an initial, a spelling variant, or a
    different middle name ("David John" vs the tree's "Daniel John").
  - *record also fits another tree couple*: another couple in the tree, with
    different names, fits the same record.
  - *two or more weddings fit about equally*.
  - *strong names but maiden name or date disagrees*.
- `husband`, `wife`: the tree's people: names, nicknames, `maiden_name`,
  `birth_year_est` (from a birth date, or from age at death), `death_date`,
  `residence`, `has_obituary`.
- `qualifier`: `null` (spouse), `former`, or `partner`.
- `marriage_years_from_obituaries`: years implied by either spouse's own
  notice ("married in 1956", "wife of 54 years").
- `excerpts`: sentences from either spouse's own obituary about the marriage,
  their parents and birth.
- `candidates` (best first, up to 8): `record_id`, `groom`, `bride` (surname
  in capitals; `__` = not recorded), `wedding_date` as transcribed, `year`
  (null when a two-digit year could be 19xx or 20xx), `possible_years`,
  `date_fits_ages`, `maiden_name_vs_tree` (`match`, `variant`, `in_given`
  = the tree's maiden name appears among her given names, `new` = the tree has
  none, `none` = the record has none, `differs`), `obituary_year`
  (`agrees`/`disagrees` with the obituaries), name-fit scores (3 exact,
  2 nickname, 1.5 spelling, 1 initial; summed over names; −2 for a clashing
  middle name), `duplicate_record_ids` (other transcriptions of the same
  wedding).
- `name_frequency.weddings_with_compatible_groom`: how many records in the
  cache have a groom whose name fits the husband. More than two means the
  name is common here.

## How to decide

Work out who each couple is from the tree and the excerpts, then compare each
candidate.

**Strong evidence for "match":**
- The obituary's marriage year (or "married 54 years" before a death) agrees
  with the record's date.
- The record's bride surname is the wife's maiden name, or her father's
  surname named in an excerpt ("daughter of the late Fred and Ida Mullin").
- Full names agree, including a middle name or a nickname the notice uses,
  and the date fits both ages (she was 16–40 at a first marriage).

**Strong evidence against (no_match):**
- The wedding date makes a spouse a child, or falls after a death.
- A different maiden name with nothing else unusual, for a common pair of
  names (John MacDonald and Mary): most likely a different couple.
- The excerpt names a different spouse, or a marriage in a different decade.
- Two-digit years: `15-Jun-05` is 1905 or 2005. Pick the reading the ages
  allow; if neither fits, it's not this couple.

**"conflict"** when you are confident the record is this couple's wedding
(e.g. the obituary's marriage year and both full names agree) but it
disagrees with the tree: a different maiden name, or a date the tree's ages
rule out. Common explanations, worth naming in `reason`:
- A widow or divorcee remarrying is recorded under her previous married
  surname; the tree's maiden name may still be right.
- A same-named parent couple (John and Mary Russell, Sr. and Jr.).
- A transcription slip in the record, or a wrong date in the tree.

**"unsure"** when the record is consistent but nothing confirms it. A
plausible name and date fit for a common name is still "unsure", not
"match".

Points specific to these records:
- The groom's given names and nickname vary: "Bill"/"William", "Ches" for
  Chesley, people known by a middle name ("MacKenzie Lewis O'Donnell" known as
  Lewis). Long names are cut off with " ...".
- Surname spelling varies: MacDonald/McDonald, O'Donnell/ODONNELL,
  Savoie/Savoy. Treat these as the same.
- The tree names married women under their married surname with the maiden
  name in parentheses: "Mary (Savoie) LeBlanc".
- Some records are duplicates of one wedding (two transcriptions with the same
  date); pick either.

Use only the information in the question; don't search elsewhere.

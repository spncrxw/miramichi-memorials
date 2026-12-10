# Deciding uncertain matches in the family tree

The family-tree resolver links people across ~8,000 Miramichi obituaries.
When it can't tell whether two records are the same person, it writes the
pair to a queue. You read each pair and decide: **same**, **different**, or
**unsure**. The resolver applies your decisions on its next run.

A wrong "same" joins two families that aren't related, and that error spreads
through the tree. A wrong "different" only leaves a link out. **When in doubt,
answer "different" or "unsure".**

## Workflow (shard queue)

Work folder: `family/work/adjudicate/` in this repo (git-ignored).

1. Claim a shard: `python3 -I family/resolver/adjudicate_claim.py <your-agent-name>`
   prints the path of a shard it moved into `family/work/adjudicate/claimed/`
   (or `NONE` when the queue is empty — then stop).
2. Read that JSONL file. Each line is one question (format below).
3. Write `family/work/adjudicate/out/<shard-name>.json`: a JSON array, one
   object per input line, in the same order, every `id` present:
   ```json
   {"id": "m_6ak3yxrhbf5h", "decision": "different", "confidence": 0.8,
    "reason": "A's John Russell is a half-brother living in 2007; B's John E. Russell has different parents (Fred and Ida vs Tom and Ella)."}
   ```
   - `decision`: `"same"`, `"different"` or `"unsure"`.
   - `confidence`: 0–1, how sure you are of that decision.
   - `reason`: one or two sentences naming the facts you used.
4. Validate: `python3 -I family/resolver/adjudicate_validate.py family/work/adjudicate/claimed/<shard>.jsonl family/work/adjudicate/out/<shard>.json`.
   Fix every error it reports and re-run until it prints `OK`.
5. Repeat from step 1 until you have done the number of shards you were asked
   to, or the queue is empty. Then report.

Never edit anything outside `family/work/adjudicate/out/`. Don't run the
resolver or any other script, don't touch the database, don't start subagents.

## What each question contains

- `kind`:
  - `mention-subject`: is a relative named in obituary A the person whose own
    obituary is B?
  - `mention-mention`: are relatives named in two obituaries the same person?
  - `duplicate-subject`: are two obituaries about the same person (the same
    notice posted twice, or by two funeral homes)?
  - `couple`: is a couple named in A (e.g. someone's parents) the same couple
    named in B? Your decision covers both people (`also_merges`).
- `score`: the resolver's own estimate (0.4–0.85). Don't anchor on it.
- `a`, `b`: the two records. Each has the name parts, sex, and:
  - for a relative: `relation` / `relation_text` (to that obituary's subject,
    whose name is `subject_of_obituary`), `deceased` (true = predeceased,
    false = survivor, null = unclear), `residence`, `spouse`, `via`;
  - for a subject: `birth_date`, `death_date`, `residence`;
  - `obituary`: id, name, funeral home, death date of that obituary's subject;
  - `relatives_in_obituary`: everyone that obituary names, with relations;
  - `already_linked_to`: other records already matched to this person;
  - `excerpt`: the obituary text (start, plus sentences naming the person).
- `evidence_for`, `evidence_against`: the resolver's reasons with weights.

## How to decide

Work out who each record is from its context, then compare.

**Strong evidence for "same":**
- Reciprocity: A names B's subject as a wife, and B names A's subject as a
  husband (likewise parent/child, siblings).
- Shared relatives in consistent positions: both name the same parents, the
  same spouse, or the same set of siblings or children.
- A rare full name plus a matching middle name, maiden name or nickname, and
  consistent places.

**Strong evidence for "different":**
- Dates that can't both be true: a relative listed as a survivor in a notice
  written after B's subject died, or predeceased before B's subject died.
  (Check the excerpt first. Extraction sometimes misreads "husband of the
  late Clara" or "husband of Clara". If everything else matches, the flag may
  be wrong.)
- Different parents, a different spouse at the same time, or ages that don't
  fit the relation (a "son" born before the subject).
- A common name (John MacDonald, Mary LeBlanc, Joseph Savoie) with nothing but
  the name in common. Many people in this community share names.
- Different places with nothing else tying them together.

**"Unsure"** when the records are consistent but nothing confirms them. A
plausible name and date match is still "unsure", not "same".

Points specific to these notices:
- Married women appear under their married surname, maiden name in
  parentheses: "Mary (Savoie) LeBlanc". A married sister listed as "Ann
  Brown" in her brother's obituary is "Ann (Smith) Brown" in her own.
- Nicknames and middle names are common: "Bud", "Sonny", "Tootsie";
  "J. Harold Young" known as "Harold". Spelling varies ("Hazel"/"Hazle",
  "MacDonald"/"McDonald").
- A relative named in an older obituary may have died years later; their own
  obituary is then the later one.
- `relation_text` is the notice's own wording; `relation` is its normalised
  form. Check the excerpt when they seem to disagree.

Use only the information in the question; don't search elsewhere.

# Extracting family relationships from obituaries

You read obituaries and write, for each one, structured JSON naming the
deceased (the **subject**) and every relative the text mentions. A later
resolver links these into a family tree across all obituaries, so precision
about *who is related how to the subject* matters more than anything else.

Output must match `family/extraction.schema.json` (schema_version 1) exactly.

## Workflow (shard queue)

Work folder: `family/work/` in this repo (git-ignored).

1. Claim a shard: `python3 -I family/claim.py <your-agent-name>` prints the
   path of an input shard it moved into `family/work/claimed/` (or `NONE` when
   the queue is empty — then stop).
2. Read that JSONL file. Each line: `{"obituary_id", "name", "funeral_home",
   "passing_date", "birth_date", "body_text"}`. `passing_date`/`birth_date`
   come from the funeral home's structured data; prefer them for the subject.
3. Write your output to `family/work/out/<shard-name>.json`: a JSON array,
   one object per input line, same order, every obituary_id present.
   Write it in pieces if you like, but the final file must be one valid array.
4. Validate: `python3 -I family/validate.py family/work/claimed/<shard>.jsonl family/work/out/<shard>.json`.
   Fix every error it reports and re-run until it prints `OK`.
5. Repeat from step 1 until you have done the number of shards you were asked
   to, or the queue is empty. Then report.

Never edit anything outside `family/work/out/`. Don't run other scripts,
don't touch the database, don't start subagents.

## Rules

**Subject.** `full_name` as the funeral home gives it (the input `name`),
cleaned of titles ("Mrs.", "Dr."); `maiden_name` from "née Smith" / "(Smith)" /
"daughter of the late John and Mary Smith" (for a married woman whose surname
differs from her parents'). Dates as `YYYY-MM-DD`, `YYYY-MM` or `YYYY` — never
guess beyond the text. `residence`: the community they lived in ("of
Miramichi", "of Chatham"). `age` if stated. `sex` from pronouns or relation
words ("his wife", "daughter of"); null if truly unclear.

**Relatives — one entry per person, never per couple.** Obituaries use
conventions; decode them:

- `son John (Mary) of Moncton` → John: child, residence Moncton;
  Mary: child_in_law, `spouse_ref` = John's ref (and John's `spouse_ref` = Mary's ref).
- `daughter Susan Smith (the late Bob)` → Susan: child, surname Smith;
  Bob: child_in_law, deceased true, surname Smith if implied.
- `sisters Ann Brown and Joan (Peter) White` → Ann: sibling; Joan: sibling;
  Peter White: sibling_in_law, spouse_ref Joan.
- `grandchildren Amy, Ben and Carl` → three grandchild entries. If the text
  ties them to a parent (`Amy and Ben (children of John)`, or a list grouped
  under each child), set `via_ref` to that parent's ref.
- `predeceased by his parents Fred and Ida (Doucet) LeBlanc` → Fred: parent,
  deceased true, surname LeBlanc; Ida: parent, deceased true, surname LeBlanc,
  maiden_name Doucet; set each other's `spouse_ref`.
- `his wife of 52 years, Margaret "Peggy" (MacDonald)` → spouse, nicknames
  ["Peggy"], maiden_name MacDonald, surname = the subject's surname.
- Fill in an implied surname: a child listed by first name only takes the
  subject's surname unless the text says otherwise; a married daughter's
  given surname is her married name and her maiden name is the subject's
  surname (for a father) — write what the text supports, put the surname
  the person is known by now in `surname`, birth surname in `maiden_name`.
- "the late", "predeceased by", "sadly missed by those who went before" →
  `deceased: true`. "survived by", "leaves to mourn" → `false`. Otherwise null.
- Step/half/adoptive/foster → `qualifier`; the relation stays the base type
  (`stepson` → relation child, qualifier step).
- A grandchild's spouse ("granddaughter Amy (Tom)") → grandchild_in_law,
  spouse_ref to the grandchild.
- Siblings' `maiden_name` is the subject's *birth* surname: for a married
  female subject that is her maiden name, not her married surname. Only set
  a maiden name the text supports (a married sister listed under a different
  surname); leave it null for brothers.
- `via_ref` from surnames alone (grandchildren sharing a child's surname) is
  fine only when exactly one child could be the parent; otherwise null.
- Short structured lists ("Parents; ...; two sisters; ...") without
  "survived by"/"predeceased" context: `deceased` null unless marked "late".
- In-laws named only by relation word ("his sister-in-law Jean") →
  sibling_in_law; parents of a spouse → parent_in_law.
- Ex-spouse, "former wife", "mother of his children" → former_spouse;
  "partner", "companion", "special friend" → partner.
- Pets, pallbearers, doctors, nurses, friends, clergy, and the funeral home
  are NOT relatives — omit them. Godparents/godchildren may be included.
- Large anonymous groups ("many nieces and nephews", "several cousins") —
  omit; only named people.
- `relation_text`: the obituary's own wording for that person.
- `ref`s are `r1`, `r2`, … in order of appearance, unique per obituary.

Use only what the text says. When an obituary is an announcement with no
family details, return an empty `relatives` array.

## Example

Input body: "LEBLANC, John Paul – ... of Chatham, passed away May 3, 2019 at
age 81. Born in Rexton, he was the son of the late Fred and Ida (Doucet)
LeBlanc. He is survived by his wife of 55 years, Rita (Savoie); son Marc
(Julie) of Moncton; daughter Lise Robichaud (Paul) of Miramichi; grandchildren
Amy and Luc; sister Anne Martin. Predeceased by brother Gérard."

Output (abridged):

```json
{"obituary_id": "mcg-1", "subject": {"full_name": "John Paul LeBlanc", "given_names": "John Paul",
  "surname": "LeBlanc", "maiden_name": null, "nicknames": [], "sex": "M", "birth_date": null,
  "birth_place": "Rexton", "death_date": "2019-05-03", "death_place": null, "residence": "Chatham", "age": 81},
 "relatives": [
  {"ref": "r1", "name": "Fred LeBlanc", "given_names": "Fred", "surname": "LeBlanc", "maiden_name": null, "nicknames": [], "sex": "M", "relation": "parent", "relation_text": "father", "qualifier": null, "deceased": true, "residence": null, "spouse_ref": "r2", "via_ref": null},
  {"ref": "r2", "name": "Ida LeBlanc", "given_names": "Ida", "surname": "LeBlanc", "maiden_name": "Doucet", "nicknames": [], "sex": "F", "relation": "parent", "relation_text": "mother", "qualifier": null, "deceased": true, "residence": null, "spouse_ref": "r1", "via_ref": null},
  {"ref": "r3", "name": "Rita LeBlanc", "given_names": "Rita", "surname": "LeBlanc", "maiden_name": "Savoie", "nicknames": [], "sex": "F", "relation": "spouse", "relation_text": "wife", "qualifier": null, "deceased": false, "residence": null, "spouse_ref": null, "via_ref": null},
  {"ref": "r4", "name": "Marc LeBlanc", "given_names": "Marc", "surname": "LeBlanc", "maiden_name": null, "nicknames": [], "sex": "M", "relation": "child", "relation_text": "son", "qualifier": null, "deceased": false, "residence": "Moncton", "spouse_ref": "r5", "via_ref": null},
  {"ref": "r5", "name": "Julie LeBlanc", "given_names": "Julie", "surname": "LeBlanc", "maiden_name": null, "nicknames": [], "sex": "F", "relation": "child_in_law", "relation_text": "daughter-in-law", "qualifier": null, "deceased": false, "residence": "Moncton", "spouse_ref": "r4", "via_ref": null},
  {"ref": "r6", "name": "Lise Robichaud", "given_names": "Lise", "surname": "Robichaud", "maiden_name": "LeBlanc", "nicknames": [], "sex": "F", "relation": "child", "relation_text": "daughter", "qualifier": null, "deceased": false, "residence": "Miramichi", "spouse_ref": "r7", "via_ref": null},
  {"ref": "r7", "name": "Paul Robichaud", "given_names": "Paul", "surname": "Robichaud", "maiden_name": null, "nicknames": [], "sex": "M", "relation": "child_in_law", "relation_text": "son-in-law", "qualifier": null, "deceased": false, "residence": "Miramichi", "spouse_ref": "r6", "via_ref": null},
  {"ref": "r8", "name": "Amy", "given_names": "Amy", "surname": null, "maiden_name": null, "nicknames": [], "sex": "F", "relation": "grandchild", "relation_text": "grandchild", "qualifier": null, "deceased": false, "residence": null, "spouse_ref": null, "via_ref": null}
 ]}
```

(Note Amy's surname is null: the text doesn't say whose child she is.
"Julie" gets the married surname LeBlanc because the convention implies it;
her maiden name is unknown.)

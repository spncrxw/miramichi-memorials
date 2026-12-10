# Cemetery normalization

Turns the burial extractions (`family/work/burial/out/*.json`, see
`family/BURIAL.md`) into `cemeteries` and `burials`
(`migrations/0004_cemeteries.sql`).

```sh
bun family/cemetery/index.ts    # -> family/work/cemeteries.sql, family/cemetery/report.md
bun family/cemetery/check.ts    # self-check on samples/sample.json
```

Options: `--in DIR` (repeatable; default `family/work/burial/out`), `--out FILE`,
`--report FILE`, `--obituaries FILE|none` (default
`family/resolver/data/obituaries.json`: burials whose obituary isn't in the
export are dropped, since `burials.obituary_id` references `obituaries(id)`).

A run takes about a second and is deterministic. `cemeteries.sql` is a full
replacement (DELETE, then multi-row INSERTs, no BEGIN/COMMIT, every statement
< 100 KB), for `wrangler d1 execute <db> --file family/work/cemeteries.sql`.
Every burial record becomes a `burials` row (cremated, scattered and unknown
too); `cemetery_id` is NULL when the name isn't linked.

## Method

**Names** (`normalize.ts`) fold to a *core* plus a *denomination*: case,
accents, punctuation and possessives go; Saint/Ste./Sts. → st; a trailing "s"
is cut from each word; "cemetery" and its misspellings, church words (church,
parish, basilica…), French (paroisse, église, de, la), the epithets apostle /
greater / archangel, and "columbarium", "rural", "adjoining" are dropped.
Denomination words (Roman Catholic, Anglican, United, Presbyterian, Baptist,
Pentecostal, …) are kept aside. A trailing ", Community" or "in Community" is
split off the name. A core left with only generic words ("church cemetery",
"parish cemetery", "family plot") is **generic** and never linked;
denomination-only names ("Catholic Cemetery") are linked only with a specific
place. A core missing its "St." ("Mary's Catholic Cemetery", from snippets
cut at "St.") takes it back when "st <core>" exists.

**Places** (`communityKey`, `samePlace`): Red Bank = Redbank, Nelson-Miramichi
= Nelson; within one cemetery name, spellings of a place are one place
(Millbank/Milbank, Howard/Howards, Bartibog/Bartibogue Bridge; but not
Blackville/Upper Blackville). "Miramichi" stands for any of the places
amalgamated into the city (Chatham, Newcastle, Douglastown, Nelson,
Loggieville, …) and a few that share its postal address (Millbank,
Barryville, Napan).

**Clusters** (`cluster.ts`), per core: records with a specific place group by
place (split by denomination when one place has two churches of the name);
"Miramichi" records join the one fitting cemetery in the city, else form a
"Miramichi" cemetery; records with no place join the one fitting cemetery of
that name anywhere, else form a cemetery with no place. When several fit, the
record is **ambiguous** and unlinked — unless one candidate holds ≥ 75% (and
≥ 3) of the records that state a place (≥ 90% when the candidates are of
different denominations): **dominant**, linked and listed in the report.
Finally, one-letter spellings in the same place merge (Moorfield/Moorefield).

**Display**: the most frequent written form; the community's most frequent
written form. `id` is `c_` + hash of the cluster key (stable across runs);
`slug` is the name plus community, the biggest cemetery keeping the plain one.

## Spot checks and fixes

`report.md` lists: unlinked generic names with every obituary id (for a
full-text follow-up), ambiguous names with their candidates, dominance links,
the biggest cemeteries, possible duplicates, every cemetery with 2+ variants,
and names without a burial-place word.

Fix with `overrides.json`, by cluster key as printed in the report
(`core|denomination|place`):

```json
{
  "merge": { "ford hallow|*|blissfield": "ford hollow|*|blissfield" },
  "names": { "st michael|catholic|chatham": { "name": "St. Michael’s Basilica Cemetery" } },
  "generic": ["holy family"],
  "dominance": 0.75
}
```

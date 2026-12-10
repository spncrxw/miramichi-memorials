// Self-check on hand-made samples: `bun family/cemetery/check.ts`.
// Exits non-zero on the first failed expectation.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cluster, type BurialRecord } from "./cluster";
import { communityKey, nameKey, samePlace, splitCommunity } from "./normalize";

// names
const k = (s: string) => nameKey(s).core;
assert.equal(k("St. Michael's Basilica Cemetery"), "st michael");
assert.equal(k("Saint Michaels cemetery"), "st michael");
assert.equal(k("St Michael’s Roman Catholic Cemetery"), "st michael");
assert.equal(nameKey("St Michael’s Roman Catholic Cemetery").denom, "catholic");
assert.equal(nameKey("Upper Blackville United Baptist Cemetery").denom, "baptist");
assert.equal(k("Parkers Ridge Cemetery"), k("Parker's Ridge Cemetery"));
assert.equal(k("Black River Community Cemetery"), k("Black River Cemetery"));
for (const g of ["the parish cemetery", "family plot", "church cemetery", "Adjoining Cemetery", "St. Cemetery", "the cemetery"])
  assert.ok(nameKey(g).generic, g);
assert.ok(!nameKey("Roman Catholic Cemetery").core && nameKey("Roman Catholic Cemetery").denom === "catholic");

// communities
assert.deepEqual(splitCommunity("St. Michael's Cemetery, Chatham"), { name: "St. Michael's Cemetery", community: "Chatham" });
assert.deepEqual(splitCommunity("Riverside Cemetery in Tabusintac"), { name: "Riverside Cemetery", community: "Tabusintac" });
assert.deepEqual(splitCommunity("St. Mary's Cemetery, Miramichi, NB"), { name: "St. Mary's Cemetery", community: "Miramichi" });
assert.equal(communityKey("Red Bank"), communityKey("Redbank"));
assert.equal(communityKey("Nelson-Miramichi"), "nelson");
assert.equal(communityKey("Chatham, Miramichi"), "chatham");
assert.ok(samePlace("millbank", "milbank"));
assert.ok(samePlace("bartibog", "bartiboguebridge"));
assert.ok(samePlace("howard", "howards"));
assert.ok(!samePlace("blackville", "upperblackville"));
assert.ok(!samePlace("nelson", "southnelson"));

// clustering, on samples/*.json
const dir = join(import.meta.dirname, "samples");
const records: BurialRecord[] = (JSON.parse(readFileSync(join(dir, "sample.json"), "utf8")) as Omit<BurialRecord, "file">[]).map(
  (r) => ({ ...r, file: "sample.json" })
);
const { clusters, parsed } = cluster(records);
const at = (id: string) => {
  const p = parsed.find((x) => x.rec.obituary_id === id)!;
  return { link: p.link, c: clusters.find((c) => c.key === p.clusterKey) ?? null };
};
const michael = at("s-michael-1").c!;
assert.equal(michael.community, "Chatham");
for (const id of ["s-michael-2", "s-michael-3", "s-michael-4", "s-michael-5"]) assert.equal(at(id).c, michael, id);
// St. Andrew's, Newcastle and Chatham, kept apart; "Miramichi" alone is ambiguous.
assert.notEqual(at("s-andrew-newcastle").c, at("s-andrew-chatham").c);
assert.equal(at("s-andrew-miramichi").link, "ambiguous");
assert.equal(at("s-andrew-bare").link, "ambiguous");
// Riverside in two places: bare record is ambiguous.
assert.equal(at("s-riverside-bare").link, "ambiguous");
// St. Stephen's United (Red Bank) vs Presbyterian (Boom Road): denomination decides.
assert.equal(at("s-stephen-united-bare").c?.community, "Red Bank");
assert.equal(at("s-stephen-presby-bare").c?.community, "Boom Road");
// generic and denomination-only
assert.equal(at("s-generic-1").link, "generic");
assert.equal(at("s-generic-2").link, "generic");
assert.equal(at("s-generic-3").link, "generic");
assert.equal(at("s-rc-rogersville").c?.community, "Rogersville");
assert.equal(at("s-rc-bare").link, "denomination-only");
// statuses without a place
assert.equal(at("s-cremated").c, null);
assert.equal(at("s-scattered").c, null);
// slugs unique
assert.equal(new Set(clusters.map((c) => c.slug)).size, clusters.length);

console.log(`ok — ${clusters.length} cemeteries from ${records.length} sample records`);

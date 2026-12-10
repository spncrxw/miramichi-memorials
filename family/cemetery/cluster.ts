// Group burial records into cemeteries.
//
// Records are grouped by name core (normalize.ts). Within a core:
//
// 1. Anchors: records whose community is a specific place (Chatham, Red
//    Bank, Tabusintac — not "Miramichi") group by that place. Two explicit
//    denominations in one place ("St. Mary's Anglican" and "St. Mary's
//    Catholic", both Newcastle) are two cemeteries; a record there that names
//    neither joins the larger.
// 2. "Miramichi" records join the one anchor inside the City of Miramichi
//    (Chatham, Newcastle, …) that fits their denomination. None: they form a
//    cemetery whose community is "Miramichi". Several: ambiguous, unlinked.
// 3. Records with no community join the one cemetery of that core (any
//    place) that fits their denomination. None: a cemetery with no community.
//    Several: ambiguous, unlinked — unless one of them holds at least
//    `dominance` (75%, and 3 or more; 90% when the candidates are of different
//    denominations) of the records that do state a place (then it is taken,
//    and the report lists it for checking).
//
// Generic names, and denomination-only names ("Catholic Cemetery") without a
// specific place, stay unlinked.

import { hash32 } from "../resolver/util";
import {
  cleanCommunity,
  cleanName,
  communityKey,
  editDistance,
  hasPlaceWord,
  inMiramichi,
  MIRAMICHI,
  nameKey,
  samePlace,
  slugify,
  splitCommunity,
} from "./normalize";

export type Status = "interred" | "later" | "cremated" | "scattered" | "columbarium" | "unknown";
export const STATUSES: Status[] = ["interred", "later", "cremated", "scattered", "columbarium", "unknown"];

export interface BurialRecord {
  obituary_id: string;
  status: Status;
  cemetery: string | null;
  community: string | null;
  detail: string | null;
  file: string;
}

/** How a record came to be in its cemetery (or why not). */
export type Link =
  | "place" // stated a specific community
  | "place-denomination" // as above, denomination inferred within the place
  | "miramichi" // stated "Miramichi", one fitting cemetery in the city
  | "unplaced" // no community, one fitting cemetery
  | "dominant" // no community, several fit, one dominates
  | "fuzzy" // a one-letter spelling variant of a cemetery in the same place
  | "override" // overrides.json
  | "generic" // unlinked: generic name
  | "denomination-only" // unlinked: "Catholic Cemetery" with no specific place
  | "ambiguous" // unlinked: several cemeteries fit
  | "forced-generic" // unlinked by overrides.json
  | "none"; // no cemetery named

export interface Parsed {
  rec: BurialRecord;
  name: string | null; // cleaned, community split off
  community: string | null; // cleaned, as used
  commKey: string | null;
  core: string;
  denom: string | null;
  generic: boolean;
  placeWord: boolean;
  /** Community in the name and in the field disagree. */
  communityConflict: string | null;
  link: Link;
  clusterKey: string | null;
  /** For ambiguous: the candidate cluster keys. */
  candidates: string[];
}

export interface Cluster {
  key: string; // "core|denom|community"
  id: string;
  slug: string;
  name: string;
  community: string | null;
  commKey: string | null;
  core: string;
  denom: string | null;
  members: Parsed[];
  variants: [string, number][]; // cleaned names, most frequent first
}

export interface Overrides {
  /** cluster key → cluster key it should join */
  merge?: Record<string, string>;
  /** cluster key → display name / community / slug */
  names?: Record<string, { name?: string; community?: string; slug?: string }>;
  /** folded cemetery names to leave unlinked */
  generic?: string[];
  /** share of placed records one candidate needs for unplaced records to join it (default 0.75, and at least 3; > 1 disables) */
  dominance?: number;
}

function denomOk(a: string | null, b: string | null): boolean {
  return a === null || b === null || a === b;
}

function key(core: string, denom: string | null, commKey: string | null): string {
  return `${core}|${denom ?? "*"}|${commKey ?? "-"}`;
}

export function parse(rec: BurialRecord, forcedGeneric: Set<string>): Parsed {
  const p: Parsed = {
    rec,
    name: null,
    community: null,
    commKey: null,
    core: "",
    denom: null,
    generic: false,
    placeWord: true,
    communityConflict: null,
    link: "none",
    clusterKey: null,
    candidates: [],
  };
  const raw = rec.cemetery?.trim();
  const fieldComm = rec.community?.trim() || null;
  if (!raw) {
    p.community = fieldComm ? cleanCommunity(fieldComm) : null;
    p.commKey = communityKey(fieldComm);
    return p;
  }
  const split = splitCommunity(raw);
  p.name = cleanName(split.name);
  const nameKeyComm = communityKey(split.community);
  const fieldKey = communityKey(fieldComm);
  // The more specific of the field and the name's tail; the field wins a tie.
  if (fieldKey && fieldKey !== MIRAMICHI) {
    p.commKey = fieldKey;
    p.community = cleanCommunity(fieldComm!);
    if (nameKeyComm && nameKeyComm !== MIRAMICHI && nameKeyComm !== fieldKey)
      p.communityConflict = `${split.community} (in name) vs ${fieldComm} (field)`;
  } else if (nameKeyComm && nameKeyComm !== MIRAMICHI) {
    p.commKey = nameKeyComm;
    p.community = cleanCommunity(split.community!);
  } else if (fieldKey || nameKeyComm) {
    p.commKey = MIRAMICHI;
    p.community = cleanCommunity(fieldComm ?? split.community!);
  }
  const nk = nameKey(split.name);
  p.core = nk.core;
  p.denom = nk.denom;
  p.generic = nk.generic || forcedGeneric.has(nk.core);
  p.placeWord = hasPlaceWord(split.name);
  if (forcedGeneric.has(nk.core)) p.link = "forced-generic";
  else if (nk.generic && nk.denom) {
    // "Catholic Cemetery, Rogersville" names a cemetery; without a specific
    // place it doesn't.
    if (p.commKey && p.commKey !== MIRAMICHI) {
      p.generic = false;
      p.core = `~${nk.denom}`;
    } else p.link = "denomination-only";
  } else if (nk.generic) p.link = "generic";
  return p;
}

interface Group {
  key: string;
  core: string;
  denom: string | null;
  commKey: string | null;
  members: Parsed[];
}

/** Split one place's records by explicit denomination; the rest join the largest. */
function byDenomination(core: string, commKey: string | null, recs: Parsed[]): Group[] {
  const denoms = new Map<string, Parsed[]>();
  const none: Parsed[] = [];
  for (const r of recs) {
    if (r.denom) {
      const l = denoms.get(r.denom) ?? [];
      l.push(r);
      denoms.set(r.denom, l);
    } else none.push(r);
  }
  if (denoms.size <= 1) {
    const denom = denoms.size ? [...denoms.keys()][0] : null;
    return [{ key: key(core, denom, commKey), core, denom, commKey, members: recs }];
  }
  const groups = [...denoms.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([denom, members]) => ({ key: key(core, denom, commKey), core, denom, commKey, members }));
  for (const r of none) r.link = "place-denomination";
  groups[0].members.push(...none);
  return groups;
}

export interface ClusterResult {
  clusters: Cluster[];
  parsed: Parsed[];
}

export function cluster(records: BurialRecord[], overrides: Overrides = {}): ClusterResult {
  const forced = new Set((overrides.generic ?? []).map((g) => nameKey(g).core || g));
  const dominance = overrides.dominance ?? 0.75;
  const parsed = records.map((r) => parse(r, forced));

  // "Mary’s Catholic Cemetery" is what's left when a snippet was cut at "St.".
  const cores = new Set(parsed.filter((p) => p.name && !p.generic).map((p) => p.core));
  for (const p of parsed)
    if (p.core && !p.core.startsWith("st ") && cores.has(`st ${p.core}`)) p.core = `st ${p.core}`;

  const byCore = new Map<string, Parsed[]>();
  for (const p of parsed) {
    if (!p.name || p.link !== "none" || p.generic) continue;
    const l = byCore.get(p.core) ?? [];
    l.push(p);
    byCore.set(p.core, l);
  }

  const groups: Group[] = [];
  for (const [core, recs] of [...byCore.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const placed = new Map<string, Parsed[]>();
    const city: Parsed[] = [];
    const bare: Parsed[] = [];
    for (const r of recs) {
      if (r.commKey && r.commKey !== MIRAMICHI) {
        const l = placed.get(r.commKey) ?? [];
        l.push(r);
        placed.set(r.commKey, l);
      } else if (r.commKey === MIRAMICHI) city.push(r);
      else bare.push(r);
    }

    // 1. anchors; spellings of one place count as one place.
    const keys = [...placed.keys()].sort(
      (a, b) => placed.get(b)!.length - placed.get(a)!.length || a.localeCompare(b)
    );
    const canon = new Map<string, string>();
    for (const k of keys) canon.set(k, keys.find((c) => canon.get(c) === c && samePlace(c, k)) ?? k);
    for (const [k, c] of canon) {
      if (k === c) continue;
      const moved = placed.get(k)!;
      for (const r of moved) r.commKey = c;
      placed.get(c)!.push(...moved);
      placed.delete(k);
    }
    const local: Group[] = [];
    for (const [ck, l] of [...placed.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      for (const r of l) if (r.link === "none") r.link = "place";
      local.push(...byDenomination(core, ck, l));
    }

    // 2. "Miramichi"
    const cityLeft: Parsed[] = [];
    for (const r of city) {
      const fits = local.filter((g) => inMiramichi(g.commKey) && denomOk(r.denom, g.denom));
      if (fits.length === 1) {
        fits[0].members.push(r);
        r.link = "miramichi";
      } else if (fits.length > 1) {
        r.link = "ambiguous";
        r.candidates = fits.map((g) => g.key);
      } else cityLeft.push(r);
    }
    if (cityLeft.length) {
      for (const r of cityLeft) r.link = "place";
      local.push(...byDenomination(core, MIRAMICHI, cityLeft));
    }

    // 3. no community
    const bareLeft: Parsed[] = [];
    for (const r of bare) {
      const fits = local.filter((g) => denomOk(r.denom, g.denom));
      if (fits.length === 1) {
        fits[0].members.push(r);
        r.link = "unplaced";
      } else if (fits.length > 1) {
        const stated = (g: Group) =>
          g.members.filter((m) => m.link === "place" || m.link === "miramichi" || m.link === "place-denomination").length;
        const total = fits.reduce((n, g) => n + stated(g), 0);
        const top = [...fits].sort((a, b) => stated(b) - stated(a))[0];
        // Churches of different denominations sharing a name need a clearer
        // majority than one cemetery in two spellings of a place.
        const mixed = new Set(fits.map((g) => g.denom).filter(Boolean)).size > 1;
        const need = mixed ? Math.max(dominance, 0.9) : dominance;
        if (stated(top) >= 3 && stated(top) / total >= need) {
          top.members.push(r);
          r.link = "dominant";
          r.candidates = fits.map((g) => g.key);
        } else {
          r.link = "ambiguous";
          r.candidates = fits.map((g) => g.key);
        }
      } else bareLeft.push(r);
    }
    if (bareLeft.length) {
      for (const r of bareLeft) r.link = "unplaced";
      local.push(...byDenomination(core, null, bareLeft));
    }
    groups.push(...local);
  }

  // Ambiguous records whose candidates were spellings of one cemetery.
  const into = fuzzyMerge(groups);
  if (into.size) {
    const live = new Map(groups.map((g) => [g.key, g]));
    const resolve = (k: string) => {
      while (into.has(k)) k = into.get(k)!;
      return k;
    };
    for (const p of parsed) {
      if (p.link !== "ambiguous") continue;
      const keys = [...new Set(p.candidates.map(resolve))];
      if (keys.length === 1) {
        live.get(keys[0])!.members.push(p);
        p.link = "fuzzy";
      }
      p.candidates = keys;
    }
  }

  // overrides: merges
  const byKey = new Map(groups.map((g) => [g.key, g]));
  for (const [from, to] of Object.entries(overrides.merge ?? {})) {
    const a = byKey.get(from);
    const b = byKey.get(to);
    if (!a || !b || a === b) continue;
    for (const m of a.members) m.link = "override";
    b.members.push(...a.members);
    a.members = [];
  }

  const clusters: Cluster[] = [];
  for (const g of groups) {
    if (!g.members.length) continue;
    const counts = new Map<string, number>();
    const comms = new Map<string, number>();
    for (const m of g.members) {
      counts.set(m.name!, (counts.get(m.name!) ?? 0) + 1);
      if (m.community && m.commKey === g.commKey) comms.set(m.community, (comms.get(m.community) ?? 0) + 1);
    }
    const variants = [...counts.entries()].sort(
      (a, b) =>
        b[1] - a[1] ||
        Number(hasPlaceWord(b[0])) - Number(hasPlaceWord(a[0])) ||
        b[0].length - a[0].length ||
        a[0].localeCompare(b[0])
    );
    const community =
      [...comms.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
    const o = overrides.names?.[g.key];
    for (const m of g.members) m.clusterKey = g.key;
    clusters.push({
      key: g.key,
      id: `c_${hash32(g.key, 12)}`,
      slug: "",
      name: o?.name ?? variants[0][0],
      community: o?.community ?? community,
      commKey: g.commKey,
      core: g.core,
      denom: g.denom,
      members: g.members,
      variants,
    });
  }

  // Slugs: the biggest cemetery keeps the plain one.
  clusters.sort((a, b) => b.members.length - a.members.length || a.key.localeCompare(b.key));
  const taken = new Set<string>();
  for (const c of clusters) {
    const base = slugify(c.name) || "cemetery";
    const comm = c.community ? slugify(c.community) : "";
    let slug = overrides.names?.[c.key]?.slug ?? (comm && !base.includes(comm) ? `${base}-${comm}` : base);
    for (let i = 2; taken.has(slug); i++) slug = `${base}${comm ? `-${comm}` : ""}-${i}`;
    taken.add(slug);
    c.slug = slug;
  }
  return { clusters, parsed };
}

/**
 * One-letter spellings of the same cemetery ("Moorfield"/"Moorefield",
 * "Little South West"/"Little Southwest"): merged into the bigger one when
 * they're in the same place, or when the smaller has no place and only one
 * cemetery is that close.
 */
function fuzzyMerge(groups: Group[]): Map<string, string> {
  const into = new Map<string, string>();
  const flat = (c: string) => c.replace(/ /g, "");
  const order = [...groups].sort((a, b) => a.members.length - b.members.length || a.key.localeCompare(b.key));
  for (const g of order) {
    if (!g.members.length || g.core.startsWith("~")) continue;
    const a = flat(g.core);
    if (a.length < 8) continue;
    const targets = groups.filter((t) => {
      if (t === g || !t.members.length || t.members.length < g.members.length) return false;
      if (g.commKey !== null && t.commKey !== g.commKey) return false;
      if (!denomOk(g.denom, t.denom) || t.core === g.core) return false;
      const b = flat(t.core);
      return b.length >= 8 && editDistance(a, b) <= (Math.min(a.length, b.length) >= 12 ? 2 : 1);
    });
    if (targets.length !== 1) continue;
    for (const m of g.members) {
      m.link = "fuzzy";
      m.commKey = targets[0].commKey;
    }
    targets[0].members.push(...g.members);
    g.members = [];
    into.set(g.key, targets[0].key);
  }
  return into;
}

/** Pairs of cemeteries whose cores are a typo apart, in places that could match. */
export function nearDuplicates(clusters: Cluster[]): [Cluster, Cluster, number][] {
  const out: [Cluster, Cluster, number][] = [];
  for (let i = 0; i < clusters.length; i++) {
    for (let j = i + 1; j < clusters.length; j++) {
      const a = clusters[i];
      const b = clusters[j];
      const placeOk =
        a.commKey === b.commKey ||
        a.commKey === null ||
        b.commKey === null ||
        (inMiramichi(a.commKey) && inMiramichi(b.commKey) && (a.commKey === MIRAMICHI || b.commKey === MIRAMICHI));
      if (!placeOk || !denomOk(a.denom, b.denom)) continue;
      if (a.core === b.core) continue; // same name, kept apart on purpose
      const d = editDistance(a.core, b.core);
      const limit = Math.min(a.core.length, b.core.length) >= 8 ? 2 : 1;
      if (d <= limit) out.push([a, b, d]);
      else if (a.core.length >= 4 && b.core.length >= 4 && (a.core.startsWith(b.core + " ") || b.core.startsWith(a.core + " ") || a.core.endsWith(" " + b.core) || b.core.endsWith(" " + a.core)))
        out.push([a, b, d]);
    }
  }
  return out;
}

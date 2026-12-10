// Cemetery names and communities: cleaning for display, folding into keys.
//
// A cemetery name folds to a *core* (the distinctive words: "st michael",
// "riverside", "boom road") plus an optional *denomination* ("catholic",
// "united", …). Church-type words, "cemetery" and its misspellings, articles
// and possessives are dropped, Saint/Ste/St. become "st", and a trailing "s" is
// cut from every word, so "St. Michael's Basilica Cemetery", "Saint Michaels
// cemetery" and "St Michael’s Roman Catholic Cemetery" share the core
// "st michael". A name whose core is empty or only generic words ("the parish
// cemetery", "family plot", "adjoining cemetery") is generic and never linked
// on its own.

/** Lowercase, no accents, apostrophes removed, other punctuation as spaces. */
export function fold(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .replace(/\b[LlDd][’'](?=\p{L})/gu, "") // French elision: L’Ascension → Ascension
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[’‘'`´]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Words that say "a burial place" or "a church", not which one. */
const NOISE = new Set([
  "cemetery", "cemetary", "cemetry", "cemeterie", "graveyard", "churchyard",
  "burial", "ground", "church", "parish", "basilica", "cathedral", "chapel",
  "community", "union", "public", "municipal", "the", "of", "and", "in", "at",
  "on", "a", "an", "columbarium", "mausoleum", "niche", "rural", "adjoining",
  "adjacent", "behind", "beside", "next", "to",
  // French: "Paroisse de L’Ascension", "Église Sainte-Anne", "cimetière"
  "paroisse", "eglise", "cimetiere", "de", "la", "le", "du", "des",
  // Saints' epithets: "St. Thomas the Apostle" is St. Thomas's in that place.
  // ("the Evangelist" is kept: it tells St. John's churches apart.)
  "apostle", "greater", "archangel",
]);

/** Denomination words; "united baptist" is baptist, not united. */
const DENOMS: Record<string, string> = {
  catholic: "catholic",
  rc: "catholic",
  anglican: "anglican",
  episcopal: "anglican",
  united: "united",
  presbyterian: "presbyterian",
  baptist: "baptist",
  pentecostal: "pentecostal",
  wesleyan: "wesleyan",
  methodist: "methodist",
  lutheran: "lutheran",
  protestant: "protestant",
};
/** Dropped with the denomination: "Roman" Catholic, "R. C.". */
const DENOM_FILLER = new Set(["roman", "r", "c"]);

/** If these are all that is left, the name doesn't identify a cemetery. */
const GENERIC = new Set([
  "family", "plot", "lot", "adjoining", "adjacent", "nearby", "local",
  "private", "old", "new", "his", "her", "their", "its", "our", "same", "home",
  "town", "village", "columbarium", "niche", "funeral", "memorial", "rural",
  "country", "small", "little", "local", "nearby", "mausoleum", "garden",
  "beside", "next", "to", "by", "with", "there", "here", "st",
]);

/** A few spelling variants seen in the notices (after the trailing-s cut). */
const SPELLING: Record<string, string> = {
  anne: "ann",
  bridgid: "bridget",
  brigid: "bridget",
  bridgett: "bridget",
  bridgette: "bridget",
  teresa: "theresa",
  micheal: "michael",
  mathew: "matthew",
  steven: "stephen",
  augustin: "augustine",
  agnes: "agne",
  mt: "mount",
  council: "counsel",
  phillip: "philip",
  ft: "fort",
};

/** The word types a burial place goes by; a name without one gets a second look. */
const PLACE_WORD =
  /\b(cemeter(y|ies)|cemetary|cemetry|graveyard|churchyard|burial|grounds?|gardens?|columbarium|mausoleum|plot|niche|memorial park)\b/i;

export function hasPlaceWord(name: string): boolean {
  return PLACE_WORD.test(name);
}

function stem(t: string): string {
  if (t === "saint" || t === "ste" || t === "sainte" || t === "st" || t === "sts" || t === "saints") return "st";
  if (t.length > 3 && t.endsWith("s") && !t.endsWith("ss")) t = t.slice(0, -1);
  return SPELLING[t] ?? t;
}

export interface NameKey {
  /** Distinctive words, folded and stemmed; "" when none. */
  core: string;
  /** "catholic", "united", … or null when the name doesn't say. */
  denom: string | null;
  /** Only generic words: "parish cemetery", "family plot", "the cemetery". */
  generic: boolean;
}

export function nameKey(name: string): NameKey {
  const words = fold(name).split(" ").filter(Boolean);
  const denoms = new Set<string>();
  const core: string[] = [];
  for (const w of words) {
    if (DENOMS[w]) {
      denoms.add(DENOMS[w]);
      continue;
    }
    if (DENOM_FILLER.has(w) || NOISE.has(w)) continue;
    core.push(stem(w));
  }
  if (denoms.has("baptist")) denoms.delete("united");
  // "Protestant" says less than any named church.
  if (denoms.size > 1) denoms.delete("protestant");
  const denom = denoms.size === 1 ? [...denoms][0] : denoms.size ? [...denoms].sort().join("+") : null;
  const generic = core.every((w) => GENERIC.has(w));
  return { core: generic ? "" : core.join(" "), denom, generic };
}

// ---------------------------------------------------------------------------
// display

const SMALL = new Set(["of", "the", "and", "in", "at", "on", "du", "de", "la", "le", "des"]);

/**
 * Tidy a name for display: one space, curly apostrophes, "St." with a
 * period, first letter capitalised. Case is otherwise kept as written.
 */
export function cleanName(s: string): string {
  let t = s
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the\s+/i, "")
    .replace(/[.,;:\s]+$/, "")
    .replace(/'/g, "’")
    .replace(/\bSt\.?\s+/g, "St. ")
    .replace(/\bSte\.?\s+/g, "Ste. ")
    .replace(/\bSaint\s+/g, "Saint ");
  // ALL CAPS or all lower case: title-case it.
  if (t === t.toUpperCase() || t === t.toLowerCase()) {
    t = t
      .toLowerCase()
      .split(" ")
      .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(" ")
      .replace(/’S\b/g, "’s");
  }
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function cleanCommunity(s: string): string {
  const t = s.replace(/\s+/g, " ").trim().replace(/[.,;:\s]+$/, "").replace(/'/g, "’");
  if (t === t.toUpperCase() || t === t.toLowerCase()) {
    return t
      .toLowerCase()
      .split(/([ -])/)
      .map((w) => (SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join("");
  }
  return t;
}

// ---------------------------------------------------------------------------
// communities

const PROVINCE = /^(n\.?\s?b\.?|new brunswick|canada|nouveau brunswick)$/i;

/**
 * The places amalgamated into the City of Miramichi in 1995 (and its usual
 * neighbourhood names). "Miramichi" on its own could be any of them.
 */
const MIRAMICHI_PARTS = new Set([
  "chatham", "newcastle", "douglastown", "nelson", "loggieville", "chathamhead",
  "douglasfield", "nordin", "bushville", "ferryroad", "morrisonsettlement",
  "lowernewcastle", "southesk", "middleisland", "nelsonmiramichi", "millbank",
  "barryville", "napan",
]);

const COMMUNITY_ALIASES: Record<string, string> = {
  nelsonmiramichi: "nelson",
  miramichicity: "miramichi",
  cityofmiramichi: "miramichi",
  miramichinb: "miramichi",
  newcastlemiramichi: "newcastle",
  chathammiramichi: "chatham",
  stmargaret: "stmargarets",
};

/** "Red Bank" = "Redbank", "Saint Margaret's" = "St. Margarets"; null for none. */
export function communityKey(s: string | null | undefined): string | null {
  if (!s) return null;
  const parts = s
    .split(/,|\s[-–—/]\s/)
    .map((p) => p.trim())
    .filter((p) => p && !PROVINCE.test(p));
  if (!parts.length) return null;
  // "Chatham, Miramichi" → the more specific part.
  const keys = parts.map((p) =>
    fold(p)
      .split(" ")
      .map((w) => (w === "saint" || w === "ste" || w === "sainte" ? "st" : w))
      .join("")
  );
  let k = keys.find((x) => x && x !== "miramichi") ?? keys[0];
  if (!k) return null;
  k = COMMUNITY_ALIASES[k] ?? k;
  if (k.includes("esgenoopetitj")) k = "esgenoopetitj";
  return k;
}

const DIRECTION = /^(upper|lower|north|south|east|west|little|big|new|old|grand)/;

/**
 * Two spellings of one place, for records that already share a cemetery
 * name: "Millbank"/"Milbank", "Howard"/"Howards", "Bartibog"/"Bartibogue
 * Bridge", "Black River"/"Black River Bridge". "Upper Blackville" and
 * "Blackville" stay apart.
 */
export function samePlace(a: string, b: string): boolean {
  if (a === b) return true;
  const norm = (k: string) => k.replace(/^mac/, "mc").replace(/s$/, "");
  const x = norm(a);
  const y = norm(b);
  if (x === y) return true;
  if (DIRECTION.test(x) !== DIRECTION.test(y)) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length >= 5 && long.startsWith(short)) return true;
  return short.length >= 7 && editDistance(x, y) <= 2;
}

export const MIRAMICHI = "miramichi";

/** True for Chatham, Newcastle, … — the places "Miramichi" can stand for. */
export function inMiramichi(key: string | null): boolean {
  return key !== null && (key === MIRAMICHI || MIRAMICHI_PARTS.has(key));
}

/**
 * Split a trailing community off a cemetery name: "St. Michael’s Cemetery,
 * Chatham" → ["St. Michael’s Cemetery", "Chatham"]; "Riverside Cemetery in
 * Tabusintac" → ["Riverside Cemetery", "Tabusintac"].
 */
export function splitCommunity(raw: string): { name: string; community: string | null } {
  const s = raw.replace(/\s+/g, " ").trim();
  const comma = s.indexOf(",");
  if (comma > 0) {
    const head = s.slice(0, comma).trim();
    const tail = s
      .slice(comma + 1)
      .split(",")
      .map((p) => p.trim())
      .filter((p) => p && !PROVINCE.test(p));
    // A tail that names another burial place is part of the name.
    if (head && !tail.some((p) => hasPlaceWord(p))) {
      const specific = tail.find((p) => fold(p) !== MIRAMICHI) ?? tail[0] ?? null;
      return { name: head, community: specific };
    }
  }
  const m = s.match(
    /^(.*\b(?:cemeter(?:y|ies)|cemetary|graveyard|churchyard|gardens?|columbarium)\b)\s+(?:in|at)\s+(?:the\s+)?([A-Z][\w’'.\- ]+)$/i
  );
  if (m && !hasPlaceWord(m[2])) return { name: m[1], community: m[2] };
  return { name: s, community: null };
}

// ---------------------------------------------------------------------------
// slugs

export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’‘'`]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

/** Levenshtein distance, for the near-duplicate list in the report. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

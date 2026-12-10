import { cleanBodyHtml, decodeEntities, htmlToText } from "@/lib/clean";
import { fetchWithRetry } from "@/lib/fetch";

/**
 * Adams Funeral Home only pushes bare announcements to the shared MCG feed;
 * the full obituary text lives on their own CFS-platform website. This module
 * scrapes adamsfh.ca politely to fill in those bodies:
 *
 *   1. POST /pax/obitsrch (the site's own month-search endpoint) to list the
 *      obituaries for a given month → name + per-person URL + photo.
 *   2. GET /obituary/<slug> and extract the `.obit-text-container` block,
 *      plus the name, dates and photo for notices the feed never carried.
 *
 * Their online archive starts in January 2012.
 */
const BASE = "https://www.adamsfh.ca";
const UA = "MiramichiMemorials/1.0 (community obituary archive)";

export const ADAMS_ENRICH_SINCE = "2011-12-01";
/** First month the site's month search returns anything for. */
export const ADAMS_FIRST_YM = "201201";

/** Raised when the site refuses us (it 403s some datacenter IPs, including
 * Cloudflare Workers); callers should stop instead of retrying every row. */
export class AdamsBlockedError extends Error {}

let cookieHeader: string | null = null;

async function ensureSession(): Promise<string> {
  if (cookieHeader) return cookieHeader;
  const res = await fetchWithRetry(`${BASE}/listings`, {
    headers: { "User-Agent": UA },
    cache: "no-store",
  });
  if (res.status === 403) throw new AdamsBlockedError("adamsfh.ca answered 403 (blocked)");
  const cookies = res.headers.getSetCookie?.() ?? [];
  cookieHeader = cookies.map((c) => c.split(";")[0]).join("; ");
  return cookieHeader;
}

export interface AdamsListing {
  slug: string;
  name: string;
  imageUrl: string | null;
}

/** Parse the HTML fragment the month search returns. */
export function parseListings(html: string): AdamsListing[] {
  const out = new Map<string, AdamsListing>();
  const linkRe =
    /<a\s+[^>]*href="\/obituary\/([^"/]+)"[^>]*aria-label="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  for (const m of html.matchAll(linkRe)) {
    const [, slug, name, inner] = m;
    if (out.has(slug)) continue;
    const img = inner.match(/background-image:url\(([^)]+)\)/)?.[1] ?? null;
    out.set(slug, { slug, name: decodeEntities(name).trim(), imageUrl: img });
  }
  return [...out.values()];
}

/** List obituaries for a month (ym = "YYYYMM") from the site's search endpoint. */
export async function adamsMonthListings(ym: string): Promise<AdamsListing[]> {
  const cookie = await ensureSession();
  const body = new URLSearchParams({
    ym,
    term: "",
    txtsrch: "0",
    sids: "9379",
    paginate: "1",
    numlistings: "100",
    showmiddlename: "0",
    candlemode: "0",
    typ: "1",
    listcity: "0",
    udn: "1",
    alpha: "1",
    dvet: "0",
    tgt: "obitlist",
  });
  const res = await fetchWithRetry(`${BASE}/pax/obitsrch`, {
    method: "POST",
    headers: {
      "User-Agent": UA,
      Cookie: cookie,
      Referer: `${BASE}/listings`,
      "Content-Type": "application/x-www-form-urlencoded",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: body.toString(),
    cache: "no-store",
  });
  if (res.status === 403) throw new AdamsBlockedError(`adamsfh obitsrch answered 403 for ym=${ym}`);
  if (!res.ok) throw new Error(`adamsfh obitsrch responded ${res.status} for ym=${ym}`);
  return parseListings(await res.text());
}

export interface AdamsDetail {
  url: string;
  /** Name as the page's heading shows it (keeps the accents the listing drops). */
  name: string | null;
  birthDate: string | null;
  passingDate: string | null;
  /** When the funeral home posted it, ISO. */
  publishedAt: string | null;
  imageUrl: string | null;
  bodyHtml: string | null;
  bodyText: string | null;
}

/** Extract the div with the given class, respecting nested divs. */
function extractDiv(html: string, className: string): string | null {
  const start = html.indexOf(`class="${className}"`);
  if (start === -1) return null;
  const open = html.lastIndexOf("<div", start);
  if (open === -1) return null;
  let depth = 0;
  const tagRe = /<\/?div\b/g;
  tagRe.lastIndex = open;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html))) {
    depth += m[0] === "<div" ? 1 : -1;
    if (depth === 0) {
      const end = html.indexOf(">", m.index) + 1;
      return html.slice(open, end);
    }
  }
  return null;
}

/** "03\/04\/2014" (US order, from the page's analytics data) → "2014-03-04". */
function usDate(s: string | undefined): string | null {
  const m = s?.match(/^(\d{1,2})\\?\/(\d{1,2})\\?\/(\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

/** Parse a detail page. Exported for tests. */
export function parseDetail(html: string, url: string): AdamsDetail {
  const container = extractDiv(html, "obit-text-container");
  const bodyHtml = cleanBodyHtml(container);
  const heading = html.match(/<h1 class="obitnameV3[^"]*">([\s\S]*?)<\/h1>/)?.[1];
  const name = heading
    ? decodeEntities(heading.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() || null
    : null;
  const birthDate = usDate(html.match(/"birthDay":"([^"]*)"/)?.[1]);
  const passingDate = usDate(html.match(/"deathDay":"([^"]*)"/)?.[1]);
  const added = html.match(/"debugDateAdded":"([^"]+)"/)?.[1];
  let publishedAt: string | null = null;
  if (added) {
    const d = new Date(added);
    if (!isNaN(d.getTime())) publishedAt = d.toISOString();
  }
  const imageUrl = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? null;
  return {
    url,
    name,
    birthDate,
    passingDate,
    publishedAt,
    imageUrl,
    bodyHtml,
    bodyText: htmlToText(bodyHtml),
  };
}

export async function adamsDetail(slug: string): Promise<AdamsDetail> {
  const url = `${BASE}/obituary/${slug}`;
  const res = await fetchWithRetry(url, {
    headers: { "User-Agent": UA },
    cache: "no-store",
  });
  if (res.status === 403) throw new AdamsBlockedError(`adamsfh detail answered 403 for ${slug}`);
  if (!res.ok) throw new Error(`adamsfh detail responded ${res.status} for ${slug}`);
  return parseDetail(await res.text(), url);
}

/** The slug of an adamsfh.ca per-person URL, if it is one. */
export function slugFromUrl(url: string | null | undefined): string | null {
  return url?.match(/adamsfh\.ca\/obituary\/([A-Za-z0-9-]+)\/?(?:[?#]|$)/i)?.[1] ?? null;
}

// ---------------------------------------------------------------------------
// name matching
//
// The feed and the site spell the same person differently: the site's listing
// drops accented letters outright ("Ccile" for "Cécile"), writes quotes as a
// literal "quot", glues credentials on ("Keoughan,R.N."), and either side may
// lead with an initial or a middle name ("M. Isabel" vs "Isabel"). Names are
// compared as tokens: the surname must agree, then given names, nicknames and
// initials are scored.

/** Titles, honorifics and credentials that say nothing about who it is. */
const NOISE = new Set([
  "rn", "bn", "lpn", "rev", "reverend", "dr", "mr", "mrs", "ms", "miss",
  "sr", "jr", "sister", "father", "fr", "deacon", "msgr", "ii", "iii",
  "csc", "cnd", "ret", "late",
]);

interface Token {
  /** Spellings to compare: accent-folded, and with accented letters dropped. */
  forms: string[];
  /** A quoted or bracketed part: a nickname or a maiden name. */
  aside: boolean;
}

export interface ParsedName {
  surname: string[];
  given: Token[];
}

function forms(raw: string): string[] {
  const lower = raw.toLowerCase();
  const folded = lower.normalize("NFD").replace(/[^a-z]/g, "");
  const dropped = lower.replace(/[^a-z]/g, "");
  return folded === dropped ? [folded] : [folded, dropped];
}

/** Split a person's name into surname and given-name tokens. `slug` is the
 * site's URL slug ("MaryElizabethBetty-Fraser"), whose camel-cased first part
 * lists the given names and nicknames the label may garble. */
export function parseName(name: string, slug?: string): ParsedName {
  const s = decodeEntities(name)
    // A literal "quot" wrapped around a nickname: "Judy quotJJquot Curran".
    .replace(/\bquot(?=[A-Z])/g, " \"")
    .replace(/(?<=[A-Za-z])quot\b/g, "\" ")
    .replace(/\b([RrBb])\.\s?([Nn])\.?(?![A-Za-z])/g, " $1$2 ")
    .replace(/[“”«»]/g, '"')
    // "Foley -Walsh" → "Foley-Walsh"
    .replace(/\s*-\s*/g, "-");

  const parts: { text: string; aside: boolean }[] = [];
  const re = /"([^"]*)"|\(([^)]*)\)|([^\s"(),.]+)/g;
  for (const m of s.matchAll(re)) {
    const inner = m[1] ?? m[2];
    if (inner !== undefined) {
      for (const w of inner.split(/[\s,.()"]+/)) if (w) parts.push({ text: w, aside: true });
    } else {
      parts.push({ text: m[3], aside: false });
    }
  }
  const tokens = parts
    .map((p) => {
      // A hyphenated name compares as a whole or by its last part
      // ("Foley-Walsh" also answers to "Walsh").
      const pieces = p.text.split("-").filter(Boolean);
      const all = [...forms(pieces.join(""))];
      if (pieces.length > 1) all.push(...forms(pieces[pieces.length - 1]));
      return { forms: [...new Set(all)], aside: p.aside };
    })
    .filter((t) => t.forms[0] && !NOISE.has(t.forms[0]));

  let surnameIdx = -1;
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (!tokens[i].aside) {
      surnameIdx = i;
      break;
    }
  }
  if (surnameIdx === -1) return { surname: [], given: [] };
  const given = tokens.filter((_, i) => i !== surnameIdx);

  if (slug) {
    const first = slug.split("-")[0] ?? "";
    for (const w of first.split(/(?=[A-Z])/)) {
      const t = { forms: forms(w), aside: true };
      if (t.forms[0].length >= 2 && !NOISE.has(t.forms[0])) given.push(t);
    }
  }
  return { surname: tokens[surnameIdx].forms, given };
}

const shareForm = (a: string[], b: string[]) => a.some((x) => b.includes(x));

/** Levenshtein distance, capped: returns `max + 1` once it's exceeded. */
function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

function surnamesAgree(a: string[], b: string[], loose: boolean): boolean {
  if (shareForm(a, b)) return true;
  if (!loose) return false;
  return a.some((x) => b.some((y) => x.length >= 5 && y.length >= 5 && editDistance(x, y, 1) <= 1));
}

/** Some token of `b` spelled like `surname`. */
const hasToken = (tokens: Token[], surname: string[]) => tokens.some((t) => shareForm(t.forms, surname));

/**
 * How strongly two names look like the same person: 0 = not the same.
 * Surnames must agree (or each side's surname appears among the other's
 * names: "Malley (Torrance)" / "Malley Torrance"). Then given names:
 * both leading with the same name scores 3, any other shared given name or
 * nickname 2, and each further shared name adds 1 ("Mary Irene" beats "Mary
 * Lourdes" for "Mary Irene MacDonald"). Without a shared name, a near-identical
 * long name ("Terrence" / "Terrance") or a leading initial that fits the other
 * side's leading name scores 1. `loose` also tolerates a one-letter surname
 * difference and shared three-letter prefixes ("Cori" / "Cornelia"): for
 * duplicate checks, never on its own to attach text to a row.
 */
export function nameScore(a: ParsedName, b: ParsedName, loose = false): number {
  if (!a.surname.length || !b.surname.length) return 0;
  if (
    !surnamesAgree(a.surname, b.surname, loose) &&
    !(hasToken(b.given, a.surname) && hasToken(a.given, b.surname))
  ) {
    return 0;
  }
  const leadA = a.given.find((t) => !t.aside);
  const leadB = b.given.find((t) => !t.aside);
  const long = (t: Token) => t.forms[0].length >= 2;

  const shared = a.given.filter((ta) => long(ta) && b.given.some((tb) => long(tb) && shareForm(ta.forms, tb.forms)));
  const distinctShared = new Set(shared.map((t) => t.forms[0])).size;
  if (distinctShared > 0) {
    const leads = !!leadA && !!leadB && long(leadA) && shareForm(leadA.forms, leadB.forms);
    return (leads ? 3 : 2) + distinctShared - 1;
  }

  for (const ta of a.given) {
    for (const tb of b.given) {
      const x = ta.forms[0];
      const y = tb.forms[0];
      if (x.length >= 6 && y.length >= 6 && editDistance(x, y, 1) <= 1) return 1;
      if (loose && x.length >= 3 && y.length >= 3 && x.slice(0, 3) === y.slice(0, 3)) return 1;
      if (loose && x.length >= 4 && y.length >= 4 && editDistance(x, y, 2) <= 2) return 1; // "Bryon" / "Byron"
    }
  }
  if (leadA && leadB) {
    const x = leadA.forms[0];
    const y = leadB.forms[0];
    if ((x.length === 1 || y.length === 1) && x[0] === y[0]) return 1;
  }
  return 0;
}

/** Loose person-name match: same surname plus a compatible given name. */
export function namesMatch(a: string, b: string, bSlug?: string): boolean {
  return nameScore(parseName(a), parseName(b, bSlug)) > 0;
}

// ---------------------------------------------------------------------------
// assigning site listings to rows

export function shiftYm(ym: string, delta: number): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(4, 6)) - 1 + delta;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}${String(mm + 1).padStart(2, "0")}`;
}

export interface MatchRow {
  id: string;
  name: string;
  /** Month of passing (or posting), "YYYYMM". */
  ym: string | null;
  /** Slug of the adamsfh.ca page the row already points at, if any. */
  slug: string | null;
}

export interface ListingMatch {
  listing: AdamsListing;
  ym: string;
  score: number;
}

/**
 * Pair rows with month listings, one-to-one. A listing in month M can belong
 * to a row whose passing month is M-1, M or M+1 (deaths late in a month are
 * often listed under the next, and the other way round). A row already
 * pointing at a listing's page keeps it; otherwise the best name score wins,
 * then the closest month.
 */
export function matchListings(
  rows: MatchRow[],
  listingsByYm: Map<string, AdamsListing[]>
): { matches: Map<string, ListingMatch>; unmatched: { listing: AdamsListing; ym: string }[] } {
  const matches = new Map<string, ListingMatch>();
  const taken = new Set<string>();
  const rowsBySlug = new Map<string, MatchRow[]>();
  for (const r of rows) {
    if (!r.slug) continue;
    const k = r.slug.toLowerCase();
    (rowsBySlug.get(k) ?? rowsBySlug.set(k, []).get(k)!).push(r);
  }

  const rowsByYm = new Map<string, MatchRow[]>();
  for (const r of rows) {
    if (r.ym) (rowsByYm.get(r.ym) ?? rowsByYm.set(r.ym, []).get(r.ym)!).push(r);
  }
  const parsed = new Map<string, ParsedName>();
  const parseRow = (r: MatchRow) =>
    parsed.get(r.id) ?? parsed.set(r.id, parseName(r.name)).get(r.id)!;
  const nearby = (ym: string) => [-1, 0, 1].flatMap((d) => rowsByYm.get(shiftYm(ym, d)) ?? []);

  // Rows already pointing at a page keep it, unless a row nearby fits the
  // page's name better: an older matcher gave "Mary Irene MacDonald" the page
  // of "Mary Lourdes MacDonald". Those are matched afresh by name below.
  for (const [ym, listings] of listingsByYm) {
    for (const l of listings) {
      if (taken.has(l.slug)) continue;
      const claimants = (rowsBySlug.get(l.slug.toLowerCase()) ?? []).filter((r) => !matches.has(r.id));
      if (claimants.length === 0) continue;
      const pl = parseName(l.name, l.slug);
      let best = claimants[0];
      let bestScore = nameScore(parseRow(best), pl);
      for (const r of claimants.slice(1)) {
        const sc = nameScore(parseRow(r), pl);
        if (sc > bestScore) [best, bestScore] = [r, sc];
      }
      const rival = nearby(ym).some(
        (r) => !claimants.includes(r) && !matches.has(r.id) && nameScore(parseRow(r), pl) > bestScore
      );
      if (rival) continue;
      matches.set(best.id, { listing: l, ym, score: 100 });
      taken.add(l.slug);
    }
  }

  const pairs: { row: MatchRow; listing: AdamsListing; ym: string; score: number; dist: number }[] = [];
  for (const [ym, listings] of listingsByYm) {
    for (const l of listings) {
      if (taken.has(l.slug)) continue;
      const pl = parseName(l.name, l.slug);
      for (const delta of [-1, 0, 1]) {
        for (const row of rowsByYm.get(shiftYm(ym, delta)) ?? []) {
          if (matches.has(row.id)) continue;
          const score = nameScore(parseRow(row), pl);
          if (score > 0) pairs.push({ row, listing: l, ym, score, dist: Math.abs(delta) });
        }
      }
    }
  }
  pairs.sort((a, b) => b.score - a.score || a.dist - b.dist);
  for (const p of pairs) {
    if (matches.has(p.row.id) || taken.has(p.listing.slug)) continue;
    matches.set(p.row.id, { listing: p.listing, ym: p.ym, score: p.score });
    taken.add(p.listing.slug);
  }

  const unmatched: { listing: AdamsListing; ym: string }[] = [];
  for (const [ym, listings] of listingsByYm) {
    for (const l of listings) if (!taken.has(l.slug)) unmatched.push({ listing: l, ym });
  }
  return { matches, unmatched };
}

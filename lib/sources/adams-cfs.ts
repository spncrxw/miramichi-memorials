import { cleanBodyHtml, htmlToText } from "@/lib/clean";
import { fetchWithRetry } from "@/lib/fetch";

/**
 * Adams Funeral Home only pushes bare announcements to the shared MCG feed;
 * the full obituary text lives on their own CFS-platform website. This module
 * scrapes adamsfh.ca politely to fill in those bodies:
 *
 *   1. POST /pax/obitsrch (the site's own month-search endpoint) to list the
 *      obituaries for a given month → name + per-person URL + photo.
 *   2. GET /obituary/<slug> and extract the `.obit-text-container` block.
 *
 * Their online archive starts around 2013; older notices are announcement-only
 * everywhere.
 */
const BASE = "https://www.adamsfh.ca";
const UA = "MiramichiMemorials/1.0 (community obituary archive)";

export const ADAMS_ENRICH_SINCE = "2012-06-01";

let cookieHeader: string | null = null;

async function ensureSession(): Promise<string> {
  if (cookieHeader) return cookieHeader;
  const res = await fetchWithRetry(`${BASE}/listings`, {
    headers: { "User-Agent": UA },
    cache: "no-store",
  });
  const cookies = res.headers.getSetCookie?.() ?? [];
  cookieHeader = cookies.map((c) => c.split(";")[0]).join("; ");
  return cookieHeader;
}

export interface AdamsListing {
  slug: string;
  name: string;
  imageUrl: string | null;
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
  if (!res.ok) throw new Error(`adamsfh obitsrch responded ${res.status} for ym=${ym}`);
  const html = await res.text();

  const out = new Map<string, AdamsListing>();
  const linkRe =
    /<a\s+[^>]*href="\/obituary\/([^"/]+)"[^>]*aria-label="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  for (const m of html.matchAll(linkRe)) {
    const [, slug, name, inner] = m;
    if (out.has(slug)) continue;
    const img = inner.match(/background-image:url\(([^)]+)\)/)?.[1] ?? null;
    out.set(slug, { slug, name: name.trim(), imageUrl: img });
  }
  return [...out.values()];
}

export interface AdamsDetail {
  bodyHtml: string | null;
  bodyText: string | null;
  url: string;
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

export async function adamsDetail(slug: string): Promise<AdamsDetail> {
  const url = `${BASE}/obituary/${slug}`;
  const res = await fetchWithRetry(url, {
    headers: { "User-Agent": UA },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`adamsfh detail responded ${res.status} for ${slug}`);
  const html = await res.text();
  const container = extractDiv(html, "obit-text-container");
  const bodyHtml = cleanBodyHtml(container);
  return { bodyHtml, bodyText: htmlToText(bodyHtml), url };
}

/** Loose person-name match: identical surname plus a compatible given name
 * ("Jerry Maurice Lanteigne" matches "Jerry M. Lanteigne"). */
export function namesMatch(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/["“”'’().,]/g, " ")
      .split(/[\s-]+/)
      .filter(Boolean);
  const ta = norm(a);
  const tb = norm(b);
  if (ta.length === 0 || tb.length === 0) return false;
  if (ta[ta.length - 1] !== tb[tb.length - 1]) return false; // surname
  const fa = ta[0];
  const fb = tb[0];
  if (fa === fb) return true;
  // Allow an initial to stand in for a full given name ("J." vs "Jerry").
  return (
    (fa.length <= 2 && fb.startsWith(fa[0])) ||
    (fb.length <= 2 && fa.startsWith(fb[0]))
  );
}

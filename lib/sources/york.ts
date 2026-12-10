import { cleanBodyHtml, cleanField, htmlToText, localTimeOfDay, toLocalDate } from "@/lib/clean";
import type { UpsertObituary } from "@/lib/db";
import { fetchWithRetry } from "@/lib/fetch";

/**
 * York Funeral Home (Fredericton) also operates the Miramichi Valley Funeral
 * Home in New Bandon. Their site (yorkfh.com) is a Tribute Center app whose
 * obituary list is served by a public JSON API, newest first, covering the
 * whole archive back to 2008. We keep the Miramichi Valley notices.
 */
const API =
  "https://api.secure.tributecenteronline.com/ClientApi/obituaries/GetObituariesExtended";
/** Identifies yorkfh.com to the API (sent by the site's own browser app). */
const DOMAIN_ID = "62b2e6d0-4447-4561-a1dc-67eb5ee25feb";
const PAGE_SIZE = 50; // server-enforced maximum
const IMAGE_BASE = "https://d1q40j6jx1d8h6.cloudfront.net/";
const SITE = "https://www.yorkfh.com";

export const YORK_HOME = "Miramichi Valley Funeral Home";
const MV_LOCATION = "Miramichi Valley Funeral Home";

/**
 * Miramichi Valley notices: labelled with the chapel as serving location (the
 * API stopped doing that in Feb 2026), or naming the chapel / New Bandon in
 * the text, or for an Upper Miramichi resident (below). Other mentions of
 * "Miramichi" (the river, the hospital, a cemetery, a relative living there)
 * belong to York's Fredericton families and are left out.
 */
const MV_TEXT = /Miramichi Valley (Chapel|Funeral Home)|New Bandon/i;

/**
 * Upper Miramichi (Boiestown and the neighbouring communities of the former
 * rural community), whose families York also serves. Extend as needed.
 */
const UPPER_MIRAMICHI =
  "Boiestown|Upper Miramichi(?! (?:Regional|High|Elementary|School|Lions?'?s?))|Holtville|Ludlow|McNamee|Hayesville";
const UM_RESIDENCE = new RegExp(`\\b(?:${UPPER_MIRAMICHI})\\b`, "i");
/** "Gary Miner of Boiestown", "passed away … in Boiestown": a residence (or
 * place of death) stated in the opening. Not "born in", "formerly/originally
 * of", parents ("daughter of … of Holtville"), or a relative "of Boiestown"
 * further down. */
const UM_OPENING = new RegExp(
  `(?<!(?:formerly|originally) )\\b(?:of|in|at home in|resident of)\\s+(?:the\\s+)?(?:${UPPER_MIRAMICHI})\\b`,
  "i"
);

function opening(text: string): string {
  const head = text.slice(0, 300);
  const cut = head.search(/\b(?:born|survived by|predeceased|daughter of|son of)\b/i);
  return cut === -1 ? head : head.slice(0, cut);
}

/** A Boiestown / Upper Miramichi resident, by residence field or opening. */
export function isUpperMiramichi(o: Pick<TributeObituary, "PlaceOfResidence" | "Description">): boolean {
  if (UM_RESIDENCE.test(o.PlaceOfResidence ?? "")) return true;
  return UM_OPENING.test(opening(htmlToText(o.Description) ?? ""));
}

export interface TributeObituary {
  Id: number;
  FullName: string | null;
  KnownAs: string | null;
  FirstName: string | null;
  LastName: string | null;
  Description: string | null;
  BirthDate: string | null;
  DeathDate: string | null;
  LastServiceDate: string | null;
  PlaceOfResidence: string | null;
  ServingLocationName: string | null;
  ThumbnailUrl: string | null;
  ImageAttributes: string | null;
}

interface ImageAttribute {
  Url?: string;
  Type?: string;
  ContentType?: string;
}

async function fetchPage(page: number): Promise<TributeObituary[]> {
  const params = new URLSearchParams({
    pageNumber: String(page),
    pageSize: String(PAGE_SIZE),
    searchTerm: "",
    sortingColumn: "3",
    servingLocationId: "0",
  });
  const res = await fetchWithRetry(`${API}?${params}`, {
    headers: {
      Accept: "application/json",
      DomainId: DOMAIN_ID,
      "User-Agent": "MiramichiMemorials/1.0 (community obituary archive)",
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Tribute Center API responded ${res.status} for page=${page}`);
  const data = (await res.json()) as TributeObituary[] | null;
  return Array.isArray(data) ? data : [];
}

/** The largest version of the portrait ("Origin"), else the thumbnail. */
function portrait(o: TributeObituary): string | null {
  let attrs: ImageAttribute[] = [];
  try {
    attrs = o.ImageAttributes ? (JSON.parse(o.ImageAttributes) as ImageAttribute[]) : [];
  } catch {
    attrs = [];
  }
  const url = attrs.find((a) => a.Type === "Origin")?.Url ?? cleanField(o.ThumbnailUrl);
  return url ? `${IMAGE_BASE}${url.replace(/^\/+/, "")}` : null;
}

/** "Cedric Wilfred O'Donnell" → "Cedric-Wilfred-ODonnell", as yorkfh.com links it. */
function pageSlug(fullName: string): string {
  return fullName
    .normalize("NFD")
    .replace(/[^A-Za-z0-9\s-]/g, "")
    .trim()
    .split(/[\s-]+/)
    .join("-");
}

export function isMiramichiValley(o: TributeObituary): boolean {
  return (
    o.ServingLocationName === MV_LOCATION ||
    MV_TEXT.test(o.Description ?? "") ||
    isUpperMiramichi(o)
  );
}

function mapRecord(o: TributeObituary): UpsertObituary | null {
  const fullName = cleanField(o.FullName) ?? cleanField(`${o.FirstName ?? ""} ${o.LastName ?? ""}`);
  if (!fullName) return null;
  const bodyHtml = cleanBodyHtml(o.Description);
  return {
    id: `york-${o.Id}`,
    source: "york",
    source_id: String(o.Id),
    name: cleanField(o.KnownAs) ?? fullName,
    funeral_home: YORK_HOME,
    image_url: portrait(o),
    body_html: bodyHtml,
    body_text: htmlToText(bodyHtml),
    birth_date: toLocalDate(o.BirthDate),
    passing_date: toLocalDate(o.DeathDate),
    funeral_date: toLocalDate(o.LastServiceDate),
    funeral_time: localTimeOfDay(o.LastServiceDate),
    // The API names no service venue; the text gives the details.
    service_location: null,
    resting: null,
    visitation: null,
    source_url: `${SITE}/obituaries/${pageSlug(fullName)}?obId=${o.Id}`,
    // The API carries no posting time; the death date stands in.
    source_created_at: null,
  };
}

export interface YorkPage {
  /** Miramichi Valley notices on this page, mapped. */
  records: UpsertObituary[];
  /** How many notices the page held before filtering. */
  scanned: number;
}

/**
 * Stream the archive newest-first, one API page per yield, until a page comes
 * back empty. `delayMs` keeps us under two requests a second.
 */
export async function* yorkPages(delayMs = 600): AsyncGenerator<YorkPage> {
  for (let page = 1; ; page++) {
    const items = await fetchPage(page);
    if (items.length === 0) return;
    const records = items
      .filter(isMiramichiValley)
      .map(mapRecord)
      .filter((r): r is UpsertObituary => r !== null);
    yield { records, scanned: items.length };
    await sleep(delayMs);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

import { cleanBodyHtml, cleanField, htmlToText } from "@/lib/clean";
import type { UpsertObituary } from "@/lib/db";
import { fetchWithRetry } from "@/lib/fetch";

/**
 * Northumberland Funeral Home publishes through Tukios. The same public API
 * their website widget calls returns the complete archive with full obituary
 * text, birth/death dates and per-person page URLs.
 */
const API = "https://websites.tukios.com/api/v1/obituaries";
const SITE_ALIAS = "af802e7f";
// Public token shipped inside Tukios' website widget (sent to every visitor's
// browser); required by the API.
const WIDGET_TOKEN = "k9PMgGzdKda2PGocioyUBzAtVwFj7FsKZlpxORi6";
const PAGE_SIZE = 50;

export const TUKIOS_HOME = "Northumberland Funeral Home";
const FALLBACK_URL = "https://www.northumberlandfh.com/obituaries";
const NO_IMAGE = "https://tukios-website-assets.s3.amazonaws.com/2021/03/noimage.jpg";

interface TukiosRecord {
  id: string;
  display_name: string;
  first_name: string | null;
  last_name: string | null;
  date_of_birth: string | null;
  date_of_death: string | null;
  obituary_text: string | null;
  default_image: string | null;
  public_url: string | null;
  is_published: boolean | null;
  city: string | null;
}

interface TukiosPage {
  data: TukiosRecord[];
  total: number;
  last_page: number;
  current_page: number;
}

async function fetchPage(page: number): Promise<TukiosPage> {
  const url = `${API}?siteAlias=${SITE_ALIAS}&page=${page}&per_page=${PAGE_SIZE}`;
  const res = await fetchWithRetry(url, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${WIDGET_TOKEN}`,
      "User-Agent": "MiramichiMemorials/1.0 (community obituary archive)",
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Tukios API responded ${res.status} for page=${page}`);
  return (await res.json()) as TukiosPage;
}

type TukiosMapped = UpsertObituary | { id: string; obituary: null };

function mapRecord(r: TukiosRecord): TukiosMapped | null {
  const name = r.display_name?.trim();
  // Unpublished records get their cached copy deleted; nameless ones skipped.
  if (r.is_published === false) return { id: `tuk-${r.id}`, obituary: null };
  if (!name) return null;
  const bodyHtml = cleanBodyHtml(r.obituary_text);
  const image =
    r.default_image && r.default_image !== NO_IMAGE ? r.default_image : null;
  return {
    id: `tuk-${r.id}`,
    source: "tukios",
    source_id: r.id,
    name,
    funeral_home: TUKIOS_HOME,
    image_url: image,
    body_html: bodyHtml,
    body_text: htmlToText(bodyHtml),
    birth_date: cleanField(r.date_of_birth),
    passing_date: cleanField(r.date_of_death),
    funeral_date: null,
    funeral_time: null,
    service_location: null,
    resting: null,
    visitation: null,
    source_url: cleanField(r.public_url) ?? FALLBACK_URL,
    source_created_at: null,
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Stream mapped records newest-first, one page per yield. */
export async function* tukiosRecords(
  delayMs = 250
): AsyncGenerator<TukiosMapped[]> {
  let page = 1;
  for (;;) {
    const res = await fetchPage(page);
    if (!res.data?.length) return;
    yield res.data.map(mapRecord).filter((r): r is TukiosMapped => r !== null);
    if (page >= res.last_page) return;
    page++;
    await sleep(delayMs);
  }
}

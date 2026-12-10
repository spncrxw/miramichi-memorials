import { cleanBodyHtml, cleanField, htmlToText, toLocalDate } from "@/lib/clean";
import type { UpsertObituary } from "@/lib/db";
import { fetchWithRetry } from "@/lib/fetch";

/**
 * MCG Media (mcgmedia.net) powers the obituary listings for the Miramichi
 * funeral homes. It exposes a public FeathersJS REST API — the same one the
 * funeral homes' own websites call from the browser.
 */
const API = "https://api.mcgmedia.net/funerals";
const IMAGE_BASE = "https://images.cwportals.com/funerals/";
const PAGE_SIZE = 50; // server-enforced maximum

/** Miramichi funeral homes we ingest from the MCG platform. (Northumberland
 * is also on MCG, but its own Tukios feed carries full text, so it has its
 * own source module.) */
export const MCG_CUSTOMERS: Record<number, { name: string; url: string }> = {
  1487: { name: "Adams Funeral Home Ltd.", url: "https://www.adamsfh.ca/listings" },
  16630: { name: "Jardine Funeral Home & Crematorium", url: "https://miramichifunerals.ca/obituaries/" },
};

interface McgFuneral {
  id: number;
  customerId: number;
  deceasedName: string;
  location: string | null;
  nextOfKin: string | null;
  resting: string | null;
  viewing: string | null;
  wishes: string | null;
  comments: string | null;
  passingDate: string | null;
  funeralDate: string | null;
  funeralTime: string | null;
  image: string | null;
  createdAt: string;
  condolencesUrl: string | null;
  private: boolean;
  company?: { str_company_name?: string };
}

interface McgPage {
  total: number;
  limit: number;
  skip: number;
  data: McgFuneral[];
}

export interface McgRecord {
  obituary: UpsertObituary | null; // null when the record is flagged private
  id: string;
  customerId: number;
}

async function fetchPage(skip: number, onlyPrivate = false): Promise<McgPage> {
  const params = new URLSearchParams();
  for (const cid of Object.keys(MCG_CUSTOMERS)) {
    params.append("customerId[$in][]", cid);
  }
  if (onlyPrivate) params.set("private", "true");
  params.set("$limit", String(PAGE_SIZE));
  params.set("$skip", String(skip));
  params.set("$sort[createdAt]", "-1");

  const res = await fetchWithRetry(`${API}?${params}`, {
    headers: {
      Accept: "application/json",
      "User-Agent": "MiramichiMemorials/1.0 (community obituary archive)",
    },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`MCG API responded ${res.status} for skip=${skip}`);
  }
  return (await res.json()) as McgPage;
}

function mapRecord(f: McgFuneral): McgRecord {
  const id = `mcg-${f.id}`;
  // Skip private records, and the occasional blank one with no name.
  if (f.private || !f.deceasedName?.trim()) return { id, customerId: f.customerId, obituary: null };

  const home =
    MCG_CUSTOMERS[f.customerId]?.name ??
    f.company?.str_company_name ??
    "Unknown funeral home";

  // Jardine's site renders a detail view for ?id=; the other homes' sites
  // don't expose stable per-person URLs, so link their listings page.
  const sourceUrl =
    cleanField(f.condolencesUrl) ??
    (f.customerId === 16630
      ? `https://miramichifunerals.ca/obituaries/?id=${f.id}`
      : MCG_CUSTOMERS[f.customerId]?.url ?? null);

  const bodyHtml = cleanBodyHtml(f.comments);

  return {
    id,
    customerId: f.customerId,
    obituary: {
      id,
      source: "mcg",
      source_id: String(f.id),
      name: f.deceasedName.trim(),
      funeral_home: home,
      image_url: f.image ? `${IMAGE_BASE}${f.image}` : null,
      body_html: bodyHtml,
      body_text: htmlToText(bodyHtml),
      birth_date: null,
      passing_date: toLocalDate(f.passingDate),
      funeral_date: toLocalDate(f.funeralDate),
      funeral_time: cleanField(f.funeralTime),
      service_location: cleanField(f.location),
      resting: cleanField(f.resting),
      visitation: cleanField(f.viewing),
      source_url: sourceUrl,
      source_created_at: f.createdAt,
    },
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Stream records newest-first. `onPage` receives each mapped page and returns
 * whether to keep going — lets the caller stop early during incremental syncs.
 */
export async function* mcgRecords(delayMs = 200): AsyncGenerator<McgRecord[]> {
  let skip = 0;
  for (;;) {
    const page = await fetchPage(skip);
    if (page.data.length === 0) return;
    yield page.data.map(mapRecord);
    skip += page.data.length;
    if (skip >= page.total) return;
    await sleep(delayMs);
  }
}

export interface McgPrivateRecord {
  id: string;
  customerId: number;
  name: string;
  passingDate: string | null;
}

/**
 * Every record currently flagged private (a handful; one request). Lets any
 * sync drop them, however far back in the feed they sit, and lets the Adams
 * site scrape avoid republishing a notice the family withdrew.
 */
export async function mcgPrivateRecords(): Promise<McgPrivateRecord[]> {
  const out: McgPrivateRecord[] = [];
  let skip = 0;
  for (;;) {
    const page = await fetchPage(skip, true);
    for (const f of page.data) {
      if (!f.private) continue; // the filter is the API's; trust but verify
      out.push({
        id: `mcg-${f.id}`,
        customerId: f.customerId,
        name: f.deceasedName ?? "",
        passingDate: toLocalDate(f.passingDate),
      });
    }
    skip += page.data.length;
    if (page.data.length === 0 || skip >= page.total) return out;
    await sleep(500);
  }
}

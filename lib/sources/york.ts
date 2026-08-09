import { XMLParser } from "fast-xml-parser";
import { cleanBodyHtml, htmlToText } from "@/lib/clean";
import type { UpsertObituary } from "@/lib/db";
import { fetchWithRetry } from "@/lib/fetch";

/**
 * York Funeral Home (Fredericton) also operates the Miramichi Valley Funeral
 * Home chapel. Their site publishes an RSS feed of recent obituaries; we keep
 * only the ones connected to Miramichi.
 */
const RSS_URL = "https://www.yorkfh.com/rss.xml";
const HOME_NAME = "Miramichi Valley Funeral Home";

interface RssItem {
  guid?: { "#text"?: string } | string;
  link?: string;
  title?: string;
  description?: string;
  pubDate?: string;
}

function itemUrl(item: RssItem): string | null {
  if (typeof item.link === "string" && item.link) return item.link;
  if (typeof item.guid === "string") return item.guid;
  return item.guid?.["#text"] ?? null;
}

export async function yorkRecords(): Promise<UpsertObituary[]> {
  const res = await fetchWithRetry(RSS_URL, {
    headers: { "User-Agent": "MiramichiMemorials/1.0 (community obituary archive)" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`York RSS responded ${res.status}`);
  const xml = await res.text();

  const parser = new XMLParser({ ignoreAttributes: false });
  const doc = parser.parse(xml);
  const rawItems = doc?.rss?.channel?.item;
  const items: RssItem[] = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];

  const out: UpsertObituary[] = [];
  for (const item of items) {
    const description = item.description ?? "";
    // Keep only services connected to Miramichi (Miramichi Valley chapel,
    // Miramichi churches/cemeteries, etc.).
    if (!/miramichi/i.test(description)) continue;

    const url = itemUrl(item);
    if (!url || !item.title) continue;
    const obId = url.match(/obId=(\d+)/)?.[1] ?? url;

    const image = description.match(/<img[^>]+src="([^"]+)"/)?.[1] ?? null;
    const bodyHtml = cleanBodyHtml(description.replace(/<img[^>]*>/g, ""));

    let createdAt: string | null = null;
    if (item.pubDate) {
      const d = new Date(item.pubDate);
      if (!isNaN(d.getTime())) createdAt = d.toISOString();
    }

    out.push({
      id: `york-${obId}`,
      source: "york",
      source_id: String(obId),
      name: String(item.title).trim(),
      funeral_home: HOME_NAME,
      image_url: image,
      body_html: bodyHtml,
      body_text: htmlToText(bodyHtml),
      birth_date: null,
      passing_date: null, // the feed doesn't carry a structured passing date
      funeral_date: null,
      funeral_time: null,
      service_location: null,
      resting: null,
      visitation: null,
      source_url: url,
      source_created_at: createdAt,
    });
  }
  return out;
}

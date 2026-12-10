import { getCloudflareContext } from "@opennextjs/cloudflare";
import { distinctNamesUsingImage, rowsNeedingPortrait, setPortrait } from "@/lib/db";
import { fetchWithRetry } from "@/lib/fetch";
import { imageIdFor, looksLikeStockImage } from "@/lib/images";

const MAX_BYTES = 10 * 1024 * 1024; // Cloudflare Images' upload limit
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface PortraitResult {
  stored: number;
  placeholders: number;
  failed: number;
  errors: string[];
}

/**
 * Copy portraits that aren't in Cloudflare Images yet, through the Worker's
 * Images binding (`IMAGES`, see alchemy.run.ts). Stock placeholders (a dove,
 * candles) are marked as such and shown as initials instead. Bounded per run;
 * `retryFailed` also retries earlier failures.
 */
export async function storePortraits(limit: number, retryFailed: boolean): Promise<PortraitResult> {
  const result: PortraitResult = { stored: 0, placeholders: 0, failed: 0, errors: [] };
  const rows = await rowsNeedingPortrait(limit, retryFailed);
  if (rows.length === 0) return result;
  const { env } = await getCloudflareContext({ async: true });

  for (const row of rows) {
    const url = row.image_url!;
    try {
      if (
        !/^https:\/\//.test(url) ||
        looksLikeStockImage(url) ||
        (await distinctNamesUsingImage(url)) >= 3
      ) {
        await setPortrait(row.id, "placeholder", null);
        result.placeholders++;
        continue;
      }

      const res = await fetchWithRetry(url, {
        headers: { "User-Agent": "MiramichiMemorials/1.0 (community obituary archive)" },
      });
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !type.startsWith("image/")) {
        throw new Error(`source answered ${res.status} ${type}`);
      }
      const bytes = await res.arrayBuffer();
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) {
        throw new Error(`source image is ${bytes.byteLength} bytes`);
      }

      const id = imageIdFor(row.id);
      const options = {
        id,
        metadata: {
          project: "miramichi-memorials",
          obituary: row.id,
          name: row.name,
          funeralHome: row.funeral_home,
          source: url,
        },
      };
      // The id is deterministic, so a changed portrait replaces the old copy.
      if (await env.IMAGES.hosted.image(id).details()) {
        await env.IMAGES.hosted.image(id).delete();
      }
      await env.IMAGES.hosted.upload(bytes, options);
      await setPortrait(row.id, "stored", id);
      result.stored++;
      await sleep(100); // stay gentle on the funeral homes' image hosts
    } catch (e) {
      result.failed++;
      result.errors.push(`${row.id}: ${e instanceof Error ? e.message : String(e)}`);
      await setPortrait(row.id, "failed", null).catch(() => {});
    }
  }
  return result;
}

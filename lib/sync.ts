import {
  applyEnrichment,
  countObituaries,
  deleteObituary,
  getSyncState,
  run,
  rowsNeedingEnrichment,
  setSyncState,
  upsertObituaries,
  type ObituaryRow,
  type UpsertObituary,
} from "@/lib/db";
import { mcgRecords, MCG_CUSTOMERS } from "@/lib/sources/mcg";
import { tukiosRecords } from "@/lib/sources/tukios";
import { yorkRecords } from "@/lib/sources/york";
import {
  ADAMS_ENRICH_SINCE,
  adamsDetail,
  adamsMonthListings,
  namesMatch,
  type AdamsListing,
} from "@/lib/sources/adams-cfs";

export interface SyncResult {
  mode: "full" | "incremental";
  added: number;
  updated: number;
  removed: number;
  enriched: number;
  scanned: number;
  startedAt: string;
  finishedAt: string;
  errors: string[];
}

/** During incremental syncs, always re-check at least this many newest pages
 * (catches edits to recently posted obituaries), then stop once a page
 * contains nothing new. */
const MIN_INCREMENTAL_PAGES = 3;

declare global {
  var __memorialsSyncPromise: Promise<SyncResult> | null | undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function syncPagedFeed(
  pages: AsyncGenerator<(UpsertObituary | { id: string; obituary: null })[]>,
  mode: "full" | "incremental",
  result: SyncResult
) {
  let pageIndex = 0;
  for await (const page of pages) {
    const toUpsert: UpsertObituary[] = [];
    for (const rec of page) {
      result.scanned++;
      if ("obituary" in rec && rec.obituary === null) {
        // Flagged private/unpublished at the source — drop our cached copy.
        result.removed += await deleteObituary(rec.id);
        continue;
      }
      toUpsert.push(rec as UpsertObituary);
    }
    const batch = await upsertObituaries(toUpsert);
    result.added += batch.added;
    result.updated += batch.updated;
    pageIndex++;
    if (mode === "incremental" && pageIndex >= MIN_INCREMENTAL_PAGES && batch.added === 0) {
      break;
    }
  }
}

async function syncMcg(mode: "full" | "incremental", result: SyncResult) {
  async function* pages() {
    for await (const page of mcgRecords()) {
      yield page.map((r) => (r.obituary ? r.obituary : { id: r.id, obituary: null as null }));
    }
  }
  await syncPagedFeed(pages(), mode, result);
}

async function syncTukios(mode: "full" | "incremental", result: SyncResult) {
  await syncPagedFeed(tukiosRecords(), mode, result);
}

async function syncYork(result: SyncResult) {
  const records = await yorkRecords();
  result.scanned += records.length;
  const batch = await upsertObituaries(records);
  result.added += batch.added;
  result.updated += batch.updated;
}

const ADAMS_HOME = MCG_CUSTOMERS[1487].name;

function effectiveYm(row: ObituaryRow): string | null {
  const d = row.passing_date ?? row.source_created_at?.slice(0, 10) ?? null;
  if (!d) return null;
  return d.slice(0, 7).replace("-", "");
}

function nextYm(ym: string): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(4, 6));
  return m === 12 ? `${y + 1}01` : `${y}${String(m + 1).padStart(2, "0")}`;
}

/**
 * Fill in full obituary text for Adams rows whose feed record only carried the
 * announcement, by scraping adamsfh.ca (month listing → detail page). Runs
 * bounded during incremental syncs; `full` sweeps everything since 2013.
 */
async function enrichAdams(mode: "full" | "incremental", result: SyncResult) {
  const rowLimit = mode === "full" ? 5000 : 40;
  const monthLimit = mode === "full" ? Infinity : 3;
  const rows = await rowsNeedingEnrichment(ADAMS_HOME, ADAMS_ENRICH_SINCE, rowLimit);
  if (rows.length === 0) return;

  const byMonth = new Map<string, ObituaryRow[]>();
  for (const row of rows) {
    const ym = effectiveYm(row);
    if (!ym) continue;
    (byMonth.get(ym) ?? byMonth.set(ym, []).get(ym)!).push(row);
  }

  const listingCache = new Map<string, AdamsListing[]>();
  async function listings(ym: string): Promise<AdamsListing[]> {
    if (!listingCache.has(ym)) {
      listingCache.set(ym, await adamsMonthListings(ym));
      await sleep(400);
    }
    return listingCache.get(ym)!;
  }

  const months = [...byMonth.keys()].sort().reverse().slice(0, monthLimit === Infinity ? undefined : monthLimit);
  for (const ym of months) {
    for (const row of byMonth.get(ym)!) {
      try {
        // A death near the end of a month is sometimes listed under the next.
        const match =
          (await listings(ym)).find((l) => namesMatch(row.name, l.name)) ??
          (await listings(nextYm(ym))).find((l) => namesMatch(row.name, l.name));
        if (!match) {
          await applyEnrichment(row.id, { body_html: null, body_text: null }, "notfound");
          continue;
        }
        const detail = await adamsDetail(match.slug);
        await sleep(350);
        if (!detail.bodyText || detail.bodyText.length < 40) {
          await applyEnrichment(row.id, { body_html: null, body_text: null }, "notfound");
          continue;
        }
        await applyEnrichment(
          row.id,
          {
            body_html: detail.bodyHtml,
            body_text: detail.bodyText,
            source_url: detail.url,
            image_url: row.image_url ? null : match.imageUrl,
          },
          "done"
        );
        result.enriched++;
      } catch (e) {
        result.errors.push(
          `adams-enrich ${row.id}: ${e instanceof Error ? e.message : String(e)}`
        );
        if (result.errors.length > 20) return; // site trouble — back off entirely
      }
    }
  }
}

async function runSyncInner(forceFull: boolean): Promise<SyncResult> {
  const mode: "full" | "incremental" =
    forceFull || (await countObituaries()) === 0 ? "full" : "incremental";

  const result: SyncResult = {
    mode,
    added: 0,
    updated: 0,
    removed: 0,
    enriched: 0,
    scanned: 0,
    startedAt: new Date().toISOString(),
    finishedAt: "",
    errors: [],
  };

  const logRes = await run("INSERT INTO sync_log (started_at, mode) VALUES (?, ?)", [
    result.startedAt,
    mode,
  ]);
  const logId = Number(logRes.lastInsertRowid);

  const steps: [string, () => Promise<void>][] = [
    ["mcg", () => syncMcg(mode, result)],
    ["tukios", () => syncTukios(mode, result)],
    ["york", () => syncYork(result)],
    ["adams-enrich", () => enrichAdams(mode, result)],
  ];
  let failures = 0;
  for (const [name, step] of steps) {
    try {
      await step();
    } catch (e) {
      failures++;
      result.errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  result.finishedAt = new Date().toISOString();
  try {
    await run(
      "UPDATE sync_log SET finished_at = ?, added = ?, updated = ?, error = ? WHERE id = ?",
      [
        result.finishedAt,
        result.added,
        result.updated,
        result.errors.join("; ").slice(0, 2000) || null,
        logId,
      ]
    );
    if (failures < steps.length) {
      await setSyncState("last_sync_at", result.finishedAt);
      if (mode === "full") await setSyncState("last_full_sync_at", result.finishedAt);
    }
  } catch (e) {
    // Bookkeeping must never take down a completed sync.
    result.errors.push(`bookkeeping: ${e instanceof Error ? e.message : String(e)}`);
  }
  return result;
}

/** Run a sync. Concurrent calls share the same in-flight run. */
export function runSync(opts: { forceFull?: boolean } = {}): Promise<SyncResult> {
  if (globalThis.__memorialsSyncPromise) return globalThis.__memorialsSyncPromise;
  const p = runSyncInner(opts.forceFull ?? false).finally(() => {
    globalThis.__memorialsSyncPromise = null;
  });
  globalThis.__memorialsSyncPromise = p;
  return p;
}

export function isSyncRunning(): boolean {
  return !!globalThis.__memorialsSyncPromise;
}

export function lastSyncAt(): Promise<string | null> {
  return getSyncState("last_sync_at");
}

export const SYNC_STALE_MS = 30 * 60 * 1000; // re-fetch every 30 minutes

export async function isStale(): Promise<boolean> {
  const last = await lastSyncAt();
  if (!last) return true;
  return Date.now() - new Date(last).getTime() > SYNC_STALE_MS;
}

/** Sync only if the cache is stale; used by the scheduler and by after(). */
export async function syncIfStale(): Promise<SyncResult | null> {
  if (isSyncRunning() || !(await isStale())) return null;
  return runSync();
}

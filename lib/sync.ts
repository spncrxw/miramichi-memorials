import {
  countObituaries,
  deleteObituary,
  getDb,
  getSyncState,
  hasObituary,
  setSyncState,
  upsertObituary,
} from "@/lib/db";
import { mcgRecords } from "@/lib/sources/mcg";
import { yorkRecords } from "@/lib/sources/york";

export interface SyncResult {
  mode: "full" | "incremental";
  added: number;
  updated: number;
  removed: number;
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

async function syncMcg(mode: "full" | "incremental", result: SyncResult) {
  let pageIndex = 0;
  for await (const page of mcgRecords()) {
    let newOnPage = 0;
    for (const rec of page) {
      result.scanned++;
      if (!rec.obituary) {
        // Flagged private at the source — remove our cached copy if present.
        if (hasObituary(rec.id)) {
          deleteObituary(rec.id);
          result.removed++;
        }
        continue;
      }
      const existed = hasObituary(rec.id);
      const outcome = upsertObituary(rec.obituary);
      if (outcome === "added") result.added++;
      if (outcome === "updated") result.updated++;
      if (!existed) newOnPage++;
    }
    pageIndex++;
    if (mode === "incremental" && pageIndex >= MIN_INCREMENTAL_PAGES && newOnPage === 0) {
      break;
    }
  }
}

async function syncYork(result: SyncResult) {
  const records = await yorkRecords();
  for (const o of records) {
    result.scanned++;
    const outcome = upsertObituary(o);
    if (outcome === "added") result.added++;
    if (outcome === "updated") result.updated++;
  }
}

async function runSyncInner(forceFull: boolean): Promise<SyncResult> {
  const mode: "full" | "incremental" =
    forceFull || countObituaries() === 0 ? "full" : "incremental";

  const result: SyncResult = {
    mode,
    added: 0,
    updated: 0,
    removed: 0,
    scanned: 0,
    startedAt: new Date().toISOString(),
    finishedAt: "",
    errors: [],
  };

  const logId = getDb()
    .prepare("INSERT INTO sync_log (started_at, mode) VALUES (?, ?)")
    .run(result.startedAt, mode).lastInsertRowid;

  try {
    await syncMcg(mode, result);
  } catch (e) {
    result.errors.push(`mcg: ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    await syncYork(result);
  } catch (e) {
    result.errors.push(`york: ${e instanceof Error ? e.message : String(e)}`);
  }

  result.finishedAt = new Date().toISOString();
  getDb()
    .prepare(
      "UPDATE sync_log SET finished_at = ?, added = ?, updated = ?, error = ? WHERE id = ?"
    )
    .run(
      result.finishedAt,
      result.added,
      result.updated,
      result.errors.join("; ") || null,
      logId
    );

  // Only mark success if at least one source fully succeeded.
  if (result.errors.length < 2) {
    setSyncState("last_sync_at", result.finishedAt);
    if (mode === "full") setSyncState("last_full_sync_at", result.finishedAt);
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

export function lastSyncAt(): string | null {
  return getSyncState("last_sync_at");
}

export const SYNC_STALE_MS = 30 * 60 * 1000; // re-fetch every 30 minutes

export function isStale(): boolean {
  const last = lastSyncAt();
  if (!last) return true;
  return Date.now() - new Date(last).getTime() > SYNC_STALE_MS;
}

/** Sync only if the cache is stale; used by the background scheduler. */
export async function syncIfStale(): Promise<SyncResult | null> {
  if (!isStale() || isSyncRunning()) return null;
  return runSync();
}

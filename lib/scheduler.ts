import { syncIfStale } from "@/lib/sync";

const CHECK_EVERY_MS = 5 * 60 * 1000; // staleness check cadence
const STARTUP_DELAY_MS = 3 * 1000; // let the server finish booting first

declare global {
   
  var __memorialsScheduler: NodeJS.Timeout | undefined;
}

async function tick() {
  try {
    const result = await syncIfStale();
    if (result) {
      console.log(
        `[memorials] ${result.mode} sync: +${result.added} added, ${result.updated} updated, ${result.enriched} enriched` +
          (result.errors.length ? ` (errors: ${result.errors.join("; ")})` : "")
      );
    }
  } catch (e) {
    console.error("[memorials] scheduled sync failed:", e);
  }
}

/** Auto-fetch new obituaries: check every few minutes, sync when the cache is
 * older than 30 minutes. Survives hot reloads via a global guard. */
export function startScheduler() {
  if (globalThis.__memorialsScheduler) return;
  globalThis.__memorialsScheduler = setInterval(tick, CHECK_EVERY_MS);
  // Don't keep a dying process alive just for the sync timer.
  globalThis.__memorialsScheduler.unref?.();
  setTimeout(tick, STARTUP_DELAY_MS).unref?.();
  console.log("[memorials] auto-fetch scheduler started");
}

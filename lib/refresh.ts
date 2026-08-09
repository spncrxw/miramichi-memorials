import { after } from "next/server";
import { syncIfStale } from "@/lib/sync";

/**
 * Auto-fetch on traffic: schedule a staleness check to run after the response
 * is sent. On Vercel this is the main freshness mechanism (with a daily cron
 * as backstop for quiet days); locally the interval scheduler usually gets
 * there first. Cheap no-op when the cache is fresh.
 */
export function refreshAfterResponse() {
  after(async () => {
    try {
      const result = await syncIfStale();
      if (result) {
        console.log(
          `[memorials] background sync: +${result.added} added, ${result.updated} updated, ${result.enriched} enriched`
        );
      }
    } catch (e) {
      console.error("[memorials] background sync failed:", e);
    }
  });
}

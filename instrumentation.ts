export async function register() {
  // The interval scheduler only makes sense on a long-lived server (local dev,
  // self-hosted `next start`). On Vercel, freshness comes from page-view
  // after() hooks plus the cron backstop.
  if (process.env.NEXT_RUNTIME === "nodejs" && !process.env.VERCEL) {
    const { startScheduler } = await import("@/lib/scheduler");
    startScheduler();
  }
}

import type { Fetcher, ScheduledController } from "@cloudflare/workers-types";

/**
 * The scheduler. The site Worker is built by OpenNext and can't export its own
 * `scheduled` handler, so this Worker fires on the Cron Triggers in
 * alchemy.run.ts and calls the site's /api/cron over a service binding. The
 * sync itself (and its staleness guard) lives in the site.
 */
interface Env {
  SITE: Fetcher;
}

const worker = {
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    // The host is ignored by a service binding; only the path matters.
    const res = await env.SITE.fetch("https://site.internal/api/cron");
    const body = await res.text();
    console.log(`[cron ${controller.cron}] /api/cron → ${res.status}: ${body.slice(0, 500)}`);
    if (!res.ok) throw new Error(`/api/cron returned ${res.status}`);
  },
};

export default worker;

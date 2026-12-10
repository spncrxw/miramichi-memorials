/**
 * CLI sync runner, for backfills too long for the Worker:
 *
 *   bun run sync                  incremental (full on an empty database)
 *   bun run sync:full             complete re-fetch + full Adams sweep
 *   bun run sync -- --remote      against PRODUCTION D1 (add --full as needed)
 *   bun run sync -- --adams       only the Adams step (adamsfh.ca blocks the
 *                                 Worker); used by scripts/launchd/
 *   bun run sync:full -- --only=york   only the listed steps (mcg, mcg-private,
 *                                 tukios, york, adams-enrich, portraits)
 *
 * Runs lib/sync.ts under Node (tsx; wrangler refuses remote bindings under
 * Bun) with a D1 binding from wrangler's getPlatformProxy:
 * the local copy in .wrangler/state by default (create it with
 * `bun run sync:local-db`), production only with --remote. The binding is
 * handed to OpenNext's getCloudflareContext() through the global it reads.
 * There is no Images binding here, so portraits are left to the deployed cron.
 */
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import type { SyncStep } from "../lib/sync";

const STEPS: SyncStep[] = ["mcg", "mcg-private", "tukios", "york", "adams-enrich", "portraits"];
const args = new Set(process.argv.slice(2));
const forceFull = args.has("--full");
const remote = args.has("--remote");
let only: SyncStep[] | undefined;
for (const a of args) {
  if (a === "--full" || a === "--remote") continue;
  if (a === "--adams") {
    // The private list keeps withdrawn notices from being re-published.
    only = ["mcg-private", "adams-enrich"];
  } else if (a.startsWith("--only=")) {
    const steps = a.slice(7).split(",").filter(Boolean);
    const bad = steps.filter((x) => !STEPS.includes(x as SyncStep));
    if (bad.length || steps.length === 0) {
      console.error(`Unknown step(s) ${bad.join(", ")}. Steps: ${STEPS.join(", ")}.`);
      process.exit(2);
    }
    only = steps as SyncStep[];
  } else {
    console.error(`Unknown option ${a}. Use --full, --remote, --adams, --only=<steps>.`);
    process.exit(2);
  }
}

const root = fileURLToPath(new URL("..", import.meta.url));

async function main() {
  const proxy = await getPlatformProxy<CloudflareEnv>({
    configPath: resolve(root, remote ? "scripts/wrangler.remote.jsonc" : "scripts/wrangler.local.jsonc"),
    persist: remote ? false : { path: resolve(root, ".wrangler/state/v3") },
    remoteBindings: remote,
    envFiles: [],
  });
  // What @opennextjs/cloudflare's getCloudflareContext() reads
  // (dist/api/cloudflare-context.js, `cloudflareContextSymbol`).
  (globalThis as Record<symbol, unknown>)[Symbol.for("__cloudflare-context__")] = {
    env: proxy.env,
    cf: proxy.cf,
    ctx: proxy.ctx,
  };

  // Imported after the context exists.
  const { runSync } = await import("../lib/sync");
  const { countObituaries } = await import("../lib/db");

  console.log(
    `${new Date().toISOString()} Starting ${forceFull ? "full" : "auto"}${only ? ` [${only.join(",")}]` : ""} ` +
      `sync against ${remote ? "PRODUCTION (remote) D1" : "local D1"}…`
  );
  const started = Date.now();
  try {
    const result = await runSync({ forceFull, only });
    for (const n of result.notes) console.log(`  · ${n}`);
    console.log(
      `Done (${result.mode}) in ${Math.round((Date.now() - started) / 1000)}s: scanned ${result.scanned}, ` +
        `added ${result.added}, updated ${result.updated}, enriched ${result.enriched}, ` +
        `removed ${result.removed}, portraits ${result.portraits}.`
    );
    if (result.errors.length) {
      console.error(`Errors (${result.errors.length}):\n  ${result.errors.join("\n  ")}`);
      process.exitCode = 1;
    }
    console.log(`Database now holds ${await countObituaries()} obituaries.`);
  } finally {
    await proxy.dispose();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

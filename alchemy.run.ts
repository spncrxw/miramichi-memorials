import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

/**
 * Production (`--stage prod`) pins every physical name and serves the site at
 * https://miramichimemorials.ca (a zone in the SPNCR Co. account). Other
 * stages get derived names and their workers.dev URL, so they never touch
 * production.
 */
const PROD = {
  siteWorkerName: "miramichi-memorials",
  domain: "miramichimemorials.ca",
  cronWorkerName: "miramichi-memorials-cron",
  databaseName: "miramichi-memorials",
};

/** The Workers runtime date. `nodejs_compat` is added for OpenNext. */
const compatibility = { date: "2026-11-01" };

/**
 * `alchemy dev` emulates every resource locally, so its state stays in
 * `.alchemy/` and needs no Cloudflare credentials. Deploys keep state in the
 * account.
 */
const devMode = process.env.ALCHEMY_DEV === "true";

export default Alchemy.Stack(
  "miramichi-memorials",
  {
    providers: Cloudflare.providers(),
    state: devMode ? Alchemy.localState() : Cloudflare.state(),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const pinned = stage === "prod" ? PROD : undefined;

    const database = yield* Cloudflare.D1.Database("Database", {
      name: pinned?.databaseName,
      // Readers are mostly in New Brunswick. Changing this replaces the
      // database (and its data).
      primaryLocationHint: "enam",
      migrations: "./migrations",
    });

    // Portrait sizes, served from Cloudflare Images (lib/images.ts). Variants
    // are account-wide, hence the `mm` prefix; names must be alphanumeric.
    // Only production owns them: other stages read the same variants, so a
    // dev stage's teardown can never delete what the live site serves.
    if (pinned) {
      yield* Cloudflare.Images.Variant("mmcard", {
        fit: "scale-down",
        width: 600,
        height: 800,
      });
      yield* Cloudflare.Images.Variant("mmportrait", {
        fit: "scale-down",
        width: 900,
        height: 1200,
      });
    }

    const site = yield* Cloudflare.Website.Nextjs("Site", {
      name: pinned?.siteWorkerName,
      domain: pinned?.domain,
      workersDev: !pinned,
      compatibility,
      openNext: { buildCommand: "bun run build" },
      // `alchemy dev` runs the real `next dev` with D1 proxied onto
      // getCloudflareContext().
      dev: { mode: "hmr" },
      env: {
        DB: database,
        // Uploads portraits to Cloudflare Images (lib/portraits.ts).
        IMAGES: Cloudflare.Images.Images("IMAGES"),
      },
    });

    // Refreshes the archive from the funeral homes' feeds. /api/cron no-ops
    // while the cache is younger than 30 minutes.
    yield* Cloudflare.Worker("Cron", {
      main: "./cron/worker.ts",
      name: pinned?.cronWorkerName,
      compatibility,
      workersDev: false,
      crons: ["*/30 * * * *"],
      env: { SITE: site },
    });

    return { url: site.url };
  }),
);

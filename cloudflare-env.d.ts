import type { D1Database, ImagesBinding } from "@cloudflare/workers-types";

/** Bindings on the site Worker, as declared in alchemy.run.ts. Read them in
 * server code with `getCloudflareContext()` from `@opennextjs/cloudflare`. */
declare global {
  interface CloudflareEnv {
    DB: D1Database;
    IMAGES: ImagesBinding;
  }
}

export {};

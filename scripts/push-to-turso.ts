/**
 * Seed the hosted Turso database from the local file database — a straight
 * copy, so the funeral homes' sites aren't re-scraped. Idempotent.
 *
 *   TURSO_DATABASE_URL=… TURSO_AUTH_TOKEN=… npx tsx scripts/push-to-turso.ts
 */
import { createClient } from "@libsql/client";
import path from "node:path";
import { getDb } from "../lib/db";

const BATCH = 100;

async function main() {
  if (!process.env.TURSO_DATABASE_URL) {
    console.error("Set TURSO_DATABASE_URL / TURSO_AUTH_TOKEN first.");
    process.exit(1);
  }

  // Remote: goes through lib/db so the schema + FTS triggers are created.
  const remote = await getDb();
  const local = createClient({
    url: `file:${path.join(process.cwd(), "data", "memorials.db")}`,
  });

  const rows = (await local.execute("SELECT * FROM obituaries")).rows;
  console.log(`Pushing ${rows.length} obituaries…`);

  const cols = [
    "id", "source", "source_id", "name", "funeral_home", "image_url",
    "body_html", "body_text", "birth_date", "passing_date", "funeral_date",
    "funeral_time", "service_location", "resting", "visitation", "source_url",
    "source_created_at", "enriched_at", "enrich_status", "first_seen_at",
    "last_synced_at",
  ];
  const sql = `INSERT OR REPLACE INTO obituaries (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`;

  for (let i = 0; i < rows.length; i += BATCH) {
    const slice = rows.slice(i, i + BATCH);
    await remote.batch(
      slice.map((r) => ({
        sql,
        args: cols.map((c) => (r[c] === undefined ? null : (r[c] as string | null))),
      })),
      "write"
    );
    process.stdout.write(`\r${Math.min(i + BATCH, rows.length)}/${rows.length}`);
  }
  console.log();

  const state = (await local.execute("SELECT key, value FROM sync_state")).rows;
  for (const s of state) {
    await remote.execute({
      sql: "INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      args: [s.key as string, s.value as string],
    });
  }

  const n = (await remote.execute("SELECT COUNT(*) AS n FROM obituaries")).rows[0].n;
  console.log(`Turso now holds ${n} obituaries.`);
}

main();

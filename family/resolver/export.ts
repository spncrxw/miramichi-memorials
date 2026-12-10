// Export obituary metadata from production D1 (read-only SELECT) to
// family/resolver/data/obituaries.json. Run once before resolving, and again
// whenever the importer has added or removed obituaries:
//   bun family/resolver/export.ts
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { OBITS_EXPORT } from "./load";
import { REPO } from "./util";

const SQL =
  "SELECT id, source, name, funeral_home, birth_date, passing_date, funeral_date, " +
  "source_created_at, length(body_text) AS text_len FROM obituaries ORDER BY id";

const out = execFileSync(
  "bunx",
  ["wrangler", "d1", "execute", "miramichi-memorials", "--remote", "--json", "--command", SQL],
  { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] },
);
const parsed = JSON.parse(out) as { results: unknown[] }[];
const rows = parsed[0]?.results ?? [];
if (rows.length < 1000) throw new Error(`unexpectedly few rows: ${rows.length}`);
mkdirSync(dirname(OBITS_EXPORT), { recursive: true });
writeFileSync(OBITS_EXPORT, JSON.stringify(rows));
console.log(`wrote ${rows.length} obituaries to ${OBITS_EXPORT}`);

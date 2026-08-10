/**
 * CLI sync runner:
 *   npm run sync         — incremental (full on first run)
 *   npm run sync:full    — force a complete re-fetch + full enrichment sweep
 */
import { runSync } from "../lib/sync";
import { countObituaries } from "../lib/db";

const forceFull = process.argv.includes("--full");

async function main() {
  console.log(`Starting ${forceFull ? "full" : "auto"} sync…`);
  const result = await runSync({ forceFull });
  console.log(
    `Done (${result.mode}): scanned ${result.scanned}, added ${result.added}, ` +
      `updated ${result.updated}, enriched ${result.enriched}, removed ${result.removed}.`
  );
  if (result.errors.length) {
    console.error("Errors:", result.errors.join("; "));
    process.exitCode = 1;
  }
  console.log(`Database now holds ${await countObituaries()} obituaries.`);
}

main();

/**
 * One-off: Northumberland's source moved from the MCG announcement feed to
 * their own Tukios feed (full text). Remove the old announcement-only rows;
 * the next sync repopulates the home from Tukios.
 */
import { run } from "../lib/db";

async function main() {
  const res = await run(
    "DELETE FROM obituaries WHERE source = 'mcg' AND funeral_home = 'Northumberland Funeral Home'"
  );
  console.log(`Removed ${res.rowsAffected} old Northumberland announcement rows.`);
}

main();

/** One-off: recompute body_text (search/excerpt text) from stored body_html. */
import { getDb } from "../lib/db";
import { htmlToText } from "../lib/clean";

const db = getDb();
const rows = db
  .prepare("SELECT id, body_html FROM obituaries WHERE body_html IS NOT NULL")
  .all() as { id: string; body_html: string }[];

const update = db.prepare("UPDATE obituaries SET body_text = ? WHERE id = ?");
let n = 0;
db.transaction(() => {
  for (const r of rows) {
    update.run(htmlToText(r.body_html), r.id);
    n++;
  }
})();
console.log(`Recomputed body_text for ${n} rows.`);

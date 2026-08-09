/** One-off: re-run the HTML cleaner over stored bodies (e.g. after tightening
 * the sanitizer) and recompute the derived plain text. */
import { getDb } from "../lib/db";
import { cleanBodyHtml, htmlToText } from "../lib/clean";

async function main() {
  const db = await getDb();
  const res = await db.execute(
    "SELECT id, body_html FROM obituaries WHERE body_html IS NOT NULL"
  );
  let changed = 0;
  for (const row of res.rows) {
    const id = row.id as string;
    const oldHtml = row.body_html as string;
    const html = cleanBodyHtml(oldHtml);
    if (html === oldHtml) continue;
    await db.execute({
      sql: "UPDATE obituaries SET body_html = ?, body_text = ? WHERE id = ?",
      args: [html, htmlToText(html), id],
    });
    changed++;
  }
  console.log(`Recleaned ${changed} of ${res.rows.length} bodies.`);
}

main();

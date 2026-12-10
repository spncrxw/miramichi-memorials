// D1-importable SQL: no BEGIN/COMMIT, every statement under MAX_STMT bytes.

const MAX_STMT = 90_000;

export function q(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  return "'" + v.replace(/'/g, "''") + "'";
}

/** Multi-row INSERTs, each statement kept under MAX_STMT bytes. */
export function inserts(table: string, cols: string[], rows: (string | number | null)[][]): string[] {
  const head = `INSERT INTO ${table} (${cols.join(", ")}) VALUES\n`;
  const out: string[] = [];
  let buf: string[] = [];
  let size = head.length;
  for (const r of rows) {
    const t = "(" + r.map(q).join(", ") + ")";
    const bytes = Buffer.byteLength(t);
    if (bytes + head.length + 2 > MAX_STMT) throw new Error(`row too large for one statement in ${table}: ${t.slice(0, 80)}`);
    if (buf.length && size + bytes + 2 > MAX_STMT) {
      out.push(head + buf.join(",\n") + ";");
      buf = [];
      size = head.length;
    }
    buf.push(t);
    size += bytes + 2;
  }
  if (buf.length) out.push(head + buf.join(",\n") + ";");
  return out;
}

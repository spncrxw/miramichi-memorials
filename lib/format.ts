/** "2026-08-05" → "August 5, 2026" (no timezone math on plain dates). */
export function fmtDate(d: string | null | undefined): string | null {
  if (!d) return null;
  const m = d.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(
    "en-CA",
    { year: "numeric", month: "long", day: "numeric" }
  );
}

export function excerpt(text: string | null | undefined, max = 150): string | null {
  if (!text) return null;
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${cut.slice(0, lastSpace > 60 ? lastSpace : max)}…`;
}

/** "1955-07-29", "2026-08-06" → "1955 – 2026" (null unless both years known). */
export function yearRange(
  birth: string | null | undefined,
  passing: string | null | undefined
): string | null {
  const by = birth?.slice(0, 4);
  const py = passing?.slice(0, 4);
  if (!by || !py) return null;
  return `${by} – ${py}`;
}

export function initials(name: string): string {
  const parts = name.split(/\s+/).filter((p) => /^[A-Za-zÀ-ÿ]/.test(p));
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

/** ISO timestamp → "August 9, 2026 at 3:12 p.m. (Atlantic)" */
export function fmtTimestamp(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleString("en-CA", {
    timeZone: "America/Moncton",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

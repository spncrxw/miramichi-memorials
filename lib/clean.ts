import sanitizeHtml from "sanitize-html";

/** Sanitize obituary HTML from external sources down to simple prose markup. */
export function cleanBodyHtml(html: string | null | undefined): string | null {
  if (!html) return null;
  const cleaned = sanitizeHtml(html, {
    allowedTags: [
      "p",
      "br",
      "b",
      "strong",
      "i",
      "em",
      "u",
      "ul",
      "ol",
      "li",
      "blockquote",
      "a",
    ],
    allowedAttributes: {
      a: ["href"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", {
        rel: "noopener noreferrer",
        target: "_blank",
      }),
    },
  })
    // Sources pad their text with empty spacer paragraphs; drop them.
    .replace(/<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>/gi, "")
    .trim();
  return cleaned || null;
}

/** Plain text of the first paragraph — used to size typographic flourishes. */
export function firstParagraphText(html: string | null | undefined): string {
  if (!html) return "";
  const m = html.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  if (!m) return "";
  return m[1].replace(/<[^>]+>/g, "").replace(/&[a-z]+;/gi, " ").trim();
}

/** Plain text version for search indexing and excerpts. */
export function htmlToText(html: string | null | undefined): string | null {
  if (!html) return null;
  const spaced = html
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, " ")
    .replace(/<br[^>]*>/gi, " ");
  const text = sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text || null;
}

/** An ISO timestamp from the source is a local-midnight date in Atlantic time;
 * convert to a plain YYYY-MM-DD in America/Moncton. */
export function toLocalDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  // A timestamp without a zone ("2026-12-03T00:00:00", Tribute Center) is
  // already local wall time: take its date as written, whatever the host's zone.
  const naive = iso.match(/^(\d{4}-\d{2}-\d{2})(?:[T ][\d:.]+)?$/);
  if (naive) return naive[1] < "1800-01-01" ? null : naive[1];
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const local = d.toLocaleDateString("en-CA", { timeZone: "America/Moncton" });
  // A Unix-epoch date is an unfilled field, not a passing in 1969.
  if (local <= "1970-01-01") return null;
  return local;
}

const EMPTYISH = new Set(["", "none", "n/a", "na", "tba", "tbd", "-", "."]);

/** Normalize free-text fields the sources sometimes fill with placeholder junk. */
export function cleanField(v: string | null | undefined): string | null {
  const t = (v ?? "").trim();
  if (!t || EMPTYISH.has(t.toLowerCase())) return null;
  return t;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
};

/** Decode HTML entities in a short text value (a name from an attribute). */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return NAMED_ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** "2026-07-24T16:00:00" → "4:00 PM" (wall time as written; null at midnight,
 * which sources use for "no time given"). */
export function localTimeOfDay(iso: string | null | undefined): string | null {
  const m = iso?.match(/T(\d{2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2];
  if (h === 0 && min === "00") return null;
  return `${h % 12 === 0 ? 12 : h % 12}:${min} ${h < 12 ? "AM" : "PM"}`;
}

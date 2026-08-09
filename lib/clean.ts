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
  }).trim();
  return cleaned || null;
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
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-CA", { timeZone: "America/Moncton" });
}

const EMPTYISH = new Set(["", "none", "n/a", "na", "tba", "tbd", "-", "."]);

/** Normalize free-text fields the sources sometimes fill with placeholder junk. */
export function cleanField(v: string | null | undefined): string | null {
  const t = (v ?? "").trim();
  if (!t || EMPTYISH.has(t.toLowerCase())) return null;
  return t;
}

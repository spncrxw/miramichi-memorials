/** Canonical site origin — set NEXT_PUBLIC_SITE_URL when a custom domain exists. */
export const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

export const siteName = "Miramichi Memorials";

export const siteDescription =
  "Where the river remembers its people — obituaries from the funeral homes of Miramichi, New Brunswick, gathered in one place and kept current.";

/** Serialize JSON-LD safely for embedding in a <script> tag. */
export function jsonLd(data: object): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

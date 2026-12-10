import type { ReactElement } from "react";

/** Shared bits for Open Graph card generation. */

export const OG_SIZE = { width: 1200, height: 630 };

const FONT_CSS_URL =
  "https://fonts.googleapis.com/css2?family=Newsreader:ital,wght@0,500;1,500&display=swap";

let fontCache: { regular: ArrayBuffer; italic: ArrayBuffer } | null = null;

/** Newsreader TTFs fetched from Google Fonts (cached per server instance).
 * Returns null when unavailable — cards then render with the default face. */
export async function loadOgFonts() {
  if (fontCache) return fontCache;
  try {
    const css = await fetch(FONT_CSS_URL, {
      // An older UA makes Google Fonts serve plain TTF, which satori needs.
      headers: { "User-Agent": "Mozilla/5.0" },
    }).then((r) => r.text());
    const faces = [
      ...css.matchAll(
        /font-style: (normal|italic);[\s\S]*?src: url\((https:[^)]+\.ttf)\)/g
      ),
    ];
    const urlFor = (style: string) => faces.find((f) => f[1] === style)?.[2];
    const regularUrl = urlFor("normal");
    const italicUrl = urlFor("italic");
    if (!regularUrl || !italicUrl) return null;
    const [regular, italic] = await Promise.all(
      [regularUrl, italicUrl].map((u) => fetch(u).then((r) => r.arrayBuffer()))
    );
    fontCache = { regular, italic };
    return fontCache;
  } catch {
    return null;
  }
}

export function ogFontsOption(
  fonts: Awaited<ReturnType<typeof loadOgFonts>>
): { name: string; data: ArrayBuffer; style: "normal" | "italic"; weight: 500 }[] | undefined {
  if (!fonts) return undefined;
  return [
    { name: "Newsreader", data: fonts.regular, style: "normal", weight: 500 },
    { name: "Newsreader", data: fonts.italic, style: "italic", weight: 500 },
  ];
}

/** Fetch a portrait and inline it for the card; null when unusable. */
export async function loadPortraitDataUri(
  url: string | null | undefined
): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, {
      // Satori only reads JPEG/PNG; stop Cloudflare Images negotiating WebP/AVIF.
      headers: {
        "User-Agent": "MiramichiMemorials/1.0 (share card)",
        Accept: "image/jpeg,image/png",
      },
    });
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") ?? "";
    if (!/jpe?g|png/i.test(ct)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 5_000_000) return null;
    const mime = /png/i.test(ct) ? "image/png" : "image/jpeg";
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export function OgRiver(): ReactElement {
  return (
    <svg
      width="760"
      height="44"
      viewBox="0 0 1200 44"
      style={{ opacity: 0.6 }}
    >
      <path
        d="M0 24 C 120 8, 220 38, 360 26 S 620 6, 780 26 S 1050 40, 1200 18"
        fill="none"
        stroke="#40656C"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export const ogPalette = {
  paper: "#F4F6F5",
  ink: "#22343A",
  inkSoft: "#5B6F74",
  river: "#40656C",
  bronze: "#96683B",
};

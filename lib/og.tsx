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

/** A small violet bloom for the card corner. */
export function OgViolet({ size = 46 }: { size?: number }): ReactElement {
  return (
    <svg
      viewBox="0 0 80 84"
      width={size}
      height={size * 1.05}
      stroke="#7C6C96"
      strokeWidth="2.2"
      strokeLinecap="round"
      fill="none"
    >
      <path d="M40 80 C 41 66, 38 46, 40 33" />
      {[0, 72, 144, 216, 288].map((a) => (
        <g key={a} transform={`rotate(${a} 40 26)`}>
          <path d="M40 26 C 36.5 21, 36.5 14.5, 40 12.5 C 43.5 14.5, 43.5 21, 40 26" />
        </g>
      ))}
      <circle cx="40" cy="26" r="2.6" fill="#96683B" stroke="none" />
      <path d="M41 68 C 50 68, 58 62, 58 54 C 58 50, 54 48, 50.5 50 C 45 53, 42 60, 41 68" />
    </svg>
  );
}

/** Fetch a portrait and inline it for the card; null when unusable. */
export async function loadPortraitDataUri(
  url: string | null | undefined
): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "MiramichiMemorials/1.0 (share card)" },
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

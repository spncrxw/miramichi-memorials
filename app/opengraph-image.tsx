import { ImageResponse } from "next/og";
import { archiveStats } from "@/lib/db";
import {
  loadOgFonts,
  ogFontsOption,
  ogPalette,
  OgRiver,
  OG_SIZE,
} from "@/lib/og";

// Rendered per request so the archive stats stay live (a build-time render
// would bake in whatever the build could see).
export const dynamic = "force-dynamic";
export const size = OG_SIZE;
export const contentType = "image/png";
export const alt =
  "Miramichi Memorials — obituaries from Miramichi, New Brunswick";

export default async function OgImage() {
  const [stats, fonts] = await Promise.all([
    archiveStats().catch(() => null),
    loadOgFonts(),
  ]);

  const line =
    stats && stats.total > 0
      ? `${stats.total.toLocaleString("en-CA")} lives remembered${stats.earliestYear ? `, ${stats.earliestYear} to today` : ""}`
      : "Remembering the people of the Miramichi";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: `linear-gradient(180deg, #F1F0E7 0%, ${ogPalette.paper} 55%)`,
          fontFamily: "Newsreader",
        }}
      >
        <div
          style={{
            fontSize: 24,
            letterSpacing: 8,
            color: ogPalette.bronze,
            textTransform: "uppercase",
          }}
        >
          Miramichi · New Brunswick
        </div>
        <div style={{ fontSize: 96, color: ogPalette.ink, marginTop: 30 }}>
          Miramichi Memorials
        </div>
        <div style={{ display: "flex", marginTop: 40 }}>
          <OgRiver />
        </div>
        <div
          style={{
            fontSize: 34,
            fontStyle: "italic",
            color: ogPalette.inkSoft,
            marginTop: 36,
          }}
        >
          {line}
        </div>
      </div>
    ),
    { ...size, fonts: ogFontsOption(fonts) }
  );
}

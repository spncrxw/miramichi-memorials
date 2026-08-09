import { ImageResponse } from "next/og";
import { getObituary } from "@/lib/db";
import { fmtDate } from "@/lib/format";
import { loadOgFonts, ogFontsOption, ogPalette, OgRiver, OG_SIZE } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Memorial notice card from Miramichi Memorials";

export default async function OgImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [o, fonts] = await Promise.all([getObituary(id), loadOgFonts()]);

  const name = o?.name ?? "Miramichi Memorials";
  const born = fmtDate(o?.birth_date);
  const passing = fmtDate(o?.passing_date);
  const dates =
    born && passing ? `${born} — ${passing}` : passing ? `Passed ${passing}` : null;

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
          background: ogPalette.paper,
          fontFamily: "Newsreader",
          padding: "60px 80px",
        }}
      >
        <div
          style={{
            fontSize: 26,
            letterSpacing: 8,
            color: ogPalette.bronze,
            textTransform: "uppercase",
          }}
        >
          Miramichi Memorials
        </div>
        <div
          style={{
            fontSize: name.length > 28 ? 64 : 84,
            color: ogPalette.ink,
            textAlign: "center",
            marginTop: 36,
            lineHeight: 1.1,
          }}
        >
          {name}
        </div>
        {dates && (
          <div
            style={{
              fontSize: 34,
              fontStyle: "italic",
              color: ogPalette.inkSoft,
              marginTop: 26,
            }}
          >
            {dates}
          </div>
        )}
        <div style={{ display: "flex", marginTop: 48 }}>
          <OgRiver />
        </div>
        {o?.funeral_home && (
          <div
            style={{
              fontSize: 22,
              letterSpacing: 5,
              color: ogPalette.inkSoft,
              textTransform: "uppercase",
              marginTop: 30,
            }}
          >
            {o.funeral_home}
          </div>
        )}
      </div>
    ),
    { ...size, fonts: ogFontsOption(fonts) }
  );
}

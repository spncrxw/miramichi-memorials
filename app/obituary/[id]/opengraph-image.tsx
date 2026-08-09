import { ImageResponse } from "next/og";
import { getObituary } from "@/lib/db";
import { fmtDate } from "@/lib/format";
import {
  loadOgFonts,
  loadPortraitDataUri,
  ogFontsOption,
  ogPalette,
  OgViolet,
  OG_SIZE,
} from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Memorial notice card from Miramichi Memorials";

export default async function OgImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const o = await getObituary(id);
  const [fonts, portrait] = await Promise.all([
    loadOgFonts(),
    loadPortraitDataUri(o?.image_url),
  ]);

  const name = o?.name ?? "Miramichi Memorials";
  const born = fmtDate(o?.birth_date);
  const passing = fmtDate(o?.passing_date);
  const dates =
    born && passing ? `${born} — ${passing}` : passing ? `Passed ${passing}` : null;

  const background = `linear-gradient(180deg, #F1F0E7 0%, ${ogPalette.paper} 55%)`;

  const textBlock = (centered: boolean) => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: centered ? "center" : "flex-start",
        maxWidth: centered ? 1000 : 640,
      }}
    >
      <div
        style={{
          fontSize: 24,
          letterSpacing: 7,
          color: ogPalette.bronze,
          textTransform: "uppercase",
        }}
      >
        Miramichi Memorials
      </div>
      <div
        style={{
          fontSize: name.length > 26 ? 56 : 72,
          color: ogPalette.ink,
          marginTop: 30,
          lineHeight: 1.08,
          textAlign: centered ? "center" : "left",
        }}
      >
        {name}
      </div>
      {dates && (
        <div
          style={{
            fontSize: 30,
            fontStyle: "italic",
            color: ogPalette.inkSoft,
            marginTop: 22,
          }}
        >
          {dates}
        </div>
      )}
      <div style={{ display: "flex", marginTop: 34 }}>
        <svg width={centered ? 640 : 460} height="30" viewBox="0 0 1200 44" style={{ opacity: 0.6 }}>
          <path
            d="M0 24 C 120 8, 220 38, 360 26 S 620 6, 780 26 S 1050 40, 1200 18"
            fill="none"
            stroke={ogPalette.river}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      </div>
      {o?.funeral_home && (
        <div
          style={{
            fontSize: 20,
            letterSpacing: 4.5,
            color: ogPalette.inkSoft,
            textTransform: "uppercase",
            marginTop: 26,
          }}
        >
          {o.funeral_home}
        </div>
      )}
    </div>
  );

  return new ImageResponse(
    portrait ? (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 70,
          background,
          fontFamily: "Newsreader",
          padding: "40px 70px",
          position: "relative",
        }}
      >
        {/* a violet laid in the corner */}
        <div style={{ position: "absolute", top: 34, left: 40, display: "flex", opacity: 0.85 }}>
          <OgViolet size={54} />
        </div>

        {/* the portrait in its mounted frame */}
        <div style={{ display: "flex", position: "relative", flexShrink: 0 }}>
          <div
            style={{
              position: "absolute",
              top: -14,
              left: -14,
              right: -14,
              bottom: -14,
              border: `2px solid ${ogPalette.bronze}`,
              borderRadius: 14,
              opacity: 0.5,
              display: "flex",
            }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={portrait}
            alt=""
            width={340}
            height={425}
            style={{
              width: 340,
              height: 425,
              objectFit: "cover",
              objectPosition: "top",
              borderRadius: 8,
              border: `1px solid ${ogPalette.river}33`,
              boxShadow: "0 14px 40px rgba(34,52,58,0.18)",
            }}
          />
        </div>

        {textBlock(false)}
      </div>
    ) : (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background,
          fontFamily: "Newsreader",
          padding: "60px 80px",
          position: "relative",
        }}
      >
        <div style={{ position: "absolute", top: 36, left: 44, display: "flex", opacity: 0.85 }}>
          <OgViolet size={54} />
        </div>
        <div style={{ position: "absolute", bottom: 36, right: 44, display: "flex", opacity: 0.85 }}>
          <OgViolet size={54} />
        </div>
        {textBlock(true)}
      </div>
    ),
    { ...size, fonts: ogFontsOption(fonts) }
  );
}

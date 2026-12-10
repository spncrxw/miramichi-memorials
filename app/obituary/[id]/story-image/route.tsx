import { ImageResponse } from "next/og";
import { getObituary } from "@/lib/db";
import { fmtDate } from "@/lib/format";
import {
  loadOgFonts,
  loadPortraitDataUri,
  ogFontsOption,
  ogPalette,
} from "@/lib/og";
import { portraitSrc } from "@/lib/images";

/**
 * A 1080×1920 story card for Instagram / Facebook / Snapchat stories: the
 * sunset wash at the top, the portrait in its mounted frame, name and dates,
 * and the site's mark at the foot. Fetched by the "Share to Story" button
 * and handed to the device share sheet.
 */

export const dynamic = "force-dynamic";

const SIZE = { width: 1080, height: 1920 };

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const o = await getObituary(id);
  if (!o) return new Response("Not found", { status: 404 });

  const [fonts, portrait] = await Promise.all([
    loadOgFonts(),
    loadPortraitDataUri(portraitSrc(o, "mmportrait")),
  ]);

  const born = fmtDate(o.birth_date);
  const passing = fmtDate(o.passing_date);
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
          // The masthead sunset, precomputed over paper: mauve high, apricot,
          // amber at the horizon, settling onto paper for the reading area.
          background:
            "linear-gradient(180deg, #E7DFEF 0%, #EFDCD2 10%, #F6E5C6 19%, #F4F1E4 30%, #F4F6F5 44%, #F4F6F5 100%)",
          fontFamily: "Newsreader",
          padding: "170px 90px 150px",
        }}
      >
        <div
          style={{
            fontSize: 30,
            letterSpacing: 11,
            color: ogPalette.bronze,
            textTransform: "uppercase",
          }}
        >
          Miramichi · New Brunswick
        </div>

        {portrait ? (
          <div
            style={{
              display: "flex",
              position: "relative",
              marginTop: 96,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                position: "absolute",
                top: -22,
                left: -22,
                right: -22,
                bottom: -22,
                border: `3px solid ${ogPalette.bronze}`,
                borderRadius: 22,
                opacity: 0.5,
                display: "flex",
              }}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={portrait}
              alt=""
              width={620}
              height={775}
              style={{
                width: 620,
                height: 775,
                objectFit: "cover",
                objectPosition: "top",
                borderRadius: 14,
                border: `2px solid ${ogPalette.river}33`,
                boxShadow: "0 24px 70px rgba(34,52,58,0.22)",
              }}
            />
          </div>
        ) : null}

        <div
          style={{
            fontSize: o.name.length > 24 ? 72 : 88,
            color: ogPalette.ink,
            marginTop: portrait ? 92 : 320,
            lineHeight: 1.1,
            textAlign: "center",
            maxWidth: 900,
          }}
        >
          {o.name}
        </div>

        {dates && (
          <div
            style={{
              fontSize: 42,
              fontStyle: "italic",
              color: ogPalette.inkSoft,
              marginTop: 40,
            }}
          >
            {dates}
          </div>
        )}

        <div style={{ display: "flex", marginTop: 66 }}>
          <svg width="560" height="40" viewBox="0 0 1200 44">
            <path
              d="M0 24 C 120 8, 220 38, 360 26 S 620 6, 780 26 S 1050 40, 1200 18"
              fill="none"
              stroke={ogPalette.river}
              strokeWidth="4"
              strokeLinecap="round"
              opacity="0.6"
            />
          </svg>
        </div>

        <div style={{ display: "flex", flexGrow: 1 }} />

        <div style={{ fontSize: 52, color: ogPalette.ink }}>
          Miramichi Memorials
        </div>
        <div
          style={{
            fontSize: 27,
            fontStyle: "italic",
            color: ogPalette.inkSoft,
            marginTop: 18,
          }}
        >
          Where the river remembers its people
        </div>
      </div>
    ),
    { ...SIZE, fonts: ogFontsOption(fonts) }
  );
}

import { ImageResponse } from "next/og";
import { lifeYears } from "@/components/family/format";
import { getFamilyView, getOwnObituary } from "@/lib/family";
import { portraitSrc } from "@/lib/images";
import {
  loadOgFonts,
  loadPortraitDataUri,
  ogFontsOption,
  ogPalette,
  OG_SIZE,
} from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Family tree card from Miramichi Memorials";

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export default async function OgImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const view = await getFamilyView(id).catch(() => null);
  const p = view?.person;
  const own = p?.obituary_id ? await getOwnObituary(p.obituary_id).catch(() => null) : null;
  const [fonts, portrait] = await Promise.all([
    loadOgFonts(),
    loadPortraitDataUri(own ? portraitSrc(own, "mmportrait") : null),
  ]);

  const name = p?.display_name ?? "Miramichi Memorials";
  const years = p ? lifeYears(p) : null;
  // Proven and probable links only — a share card has no room to explain the rest.
  const counts: string[] = [];
  if (view) {
    const sure = <T extends { possible: boolean }>(xs: T[]) => xs.filter((x) => !x.possible).length;
    const parents = sure(view.parents);
    const spouses = sure(view.spouses);
    const siblings = sure(view.siblings);
    const children = sure(view.children);
    const grandchildren = sure(view.grandchildren);
    if (parents) counts.push(plural(parents, "parent", "parents"));
    if (spouses) counts.push(plural(spouses, "spouse", "spouses"));
    if (siblings) counts.push(plural(siblings, "sibling", "siblings"));
    if (children) counts.push(plural(children, "child", "children"));
    if (grandchildren) counts.push(plural(grandchildren, "grandchild", "grandchildren"));
  }

  const background = `linear-gradient(180deg, #F1F0E7 0%, ${ogPalette.paper} 55%)`;
  const centered = !portrait;

  const text = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: centered ? "center" : "flex-start",
        maxWidth: centered ? 1000 : 640,
      }}
    >
      <div style={{ fontSize: 24, letterSpacing: 7, color: ogPalette.bronze, textTransform: "uppercase" }}>
        Family tree · Miramichi Memorials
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
      {years && (
        <div style={{ fontSize: 30, fontStyle: "italic", color: ogPalette.inkSoft, marginTop: 22 }}>
          {years}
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
      {counts.length > 0 && (
        <div style={{ fontSize: 26, color: ogPalette.inkSoft, marginTop: 26, textAlign: centered ? "center" : "left" }}>
          {counts.join(" · ")}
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
        }}
      >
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
        {text}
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
        }}
      >
        {text}
      </div>
    ),
    { ...size, fonts: ogFontsOption(fonts) }
  );
}

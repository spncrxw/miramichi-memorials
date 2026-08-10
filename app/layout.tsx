import type { Metadata } from "next";
import { GoogleAnalytics } from "@next/third-parties/google";
import { Archivo, Newsreader } from "next/font/google";
import Link from "next/link";
import { CentennialBridge } from "@/components/Bridge";
import { RiverPanorama } from "@/components/Flora";
import { SunsetSky } from "@/components/Sky";
import { DisplayOptions } from "@/components/DisplayOptions";
import { archiveStats } from "@/lib/db";
import { siteDescription, siteName, siteUrl } from "@/lib/site";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-news",
});

const archivo = Archivo({
  subsets: ["latin"],
  variable: "--font-arch",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Miramichi Memorials",
    template: "%s — Miramichi Memorials",
  },
  description: siteDescription,
  openGraph: {
    siteName,
    type: "website",
    locale: "en_CA",
  },
  twitter: {
    card: "summary_large_image",
  },
};

/** Re-applies saved viewing options before first paint (no flash). */
const displayInit = `try{var s=JSON.parse(localStorage.getItem("mm-display")||"{}");var d=document.documentElement.dataset;if(s.text)d.text=s.text;if(s.contrast)d.contrast=s.contrast;if(s.motion)d.motion=s.motion;}catch(e){}`;

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const stats = await archiveStats().catch(() => null);

  return (
    <html lang="en" className={`${newsreader.variable} ${archivo.variable}`}>
      <body className="flex min-h-screen flex-col">
        <script dangerouslySetInnerHTML={{ __html: displayInit }} />
        <a href="#notices" className="skip-link eyebrow">
          Skip to notices
        </a>

        {/* the evening sky across the whole top of the page */}
        <SunsetSky />

        <header className="relative mx-auto w-full max-w-6xl px-5 pt-16 pb-2 text-center sm:pt-10">
          <DisplayOptions />
          <Link href="/" className="inline-block w-full max-w-xl no-underline">
            <span className="eyebrow eyebrow-bronze rise rise-1 block pb-1">
              Miramichi · New Brunswick
            </span>
            <CentennialBridge className="mx-auto w-[96%] max-w-xl" />
            <h1 className="display rise rise-2 -mt-1 text-4xl sm:text-5xl">
              Miramichi Memorials
            </h1>
          </Link>
        </header>

        <main id="notices" className="mx-auto w-full max-w-6xl grow px-5 pb-16">
          {children}
        </main>

        <footer className="border-t border-[var(--hairline)]">
          <RiverPanorama />
          <div className="bg-[var(--water)]/60">
            <div className="mx-auto max-w-3xl px-5 py-10 text-center text-[0.95rem] leading-relaxed text-[var(--ink-soft)]">
              {stats && stats.total > 0 && (
                <p className="display pb-4 text-lg italic text-[var(--ink)]">
                  {stats.total.toLocaleString("en-CA")} lives remembered
                  {stats.earliestYear ? `, reaching back to ${stats.earliestYear}` : ""}.
                </p>
              )}
              <p>
                Notices are gathered automatically from the funeral homes serving
                the Miramichi —{" "}
                <a href="https://miramichifunerals.ca" className="underline">
                  Jardine
                </a>{" "}
                (carrying the Bell&rsquo;s and Davidson&rsquo;s archives),{" "}
                <a href="https://www.adamsfh.ca" className="underline">
                  Adams
                </a>
                ,{" "}
                <a href="https://www.northumberlandfh.com" className="underline">
                  Northumberland
                </a>
                , and{" "}
                <a href="https://www.yorkfh.com" className="underline">
                  Miramichi Valley
                </a>
                . Each notice links back to the funeral home&rsquo;s own page,
                where condolences may be offered to the family.
              </p>
              <p className="pt-4">
                New notices are fetched automatically throughout the day.
              </p>
            </div>
          </div>
        </footer>
      </body>
      <GoogleAnalytics gaId="G-NF7RFCEJL3" />
    </html>
  );
}

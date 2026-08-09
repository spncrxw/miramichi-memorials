import type { Metadata } from "next";
import { Archivo, Newsreader } from "next/font/google";
import Link from "next/link";
import { RiverLine } from "@/components/RiverLine";
import { RiverPanorama } from "@/components/Flora";
import { DisplayOptions } from "@/components/DisplayOptions";
import { archiveStats } from "@/lib/db";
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

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Miramichi Memorials",
    template: "%s — Miramichi Memorials",
  },
  description:
    "Where the river remembers its people — obituaries from the funeral homes of Miramichi, New Brunswick, gathered in one place and kept current.",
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

        <header className="relative mx-auto w-full max-w-6xl px-5 pt-10 pb-2 text-center">
          <DisplayOptions />
          <Link href="/" className="inline-block no-underline">
            <span className="eyebrow eyebrow-bronze rise rise-1 block pb-2">
              Miramichi · New Brunswick
            </span>
            <h1 className="display rise rise-1 text-4xl sm:text-5xl">
              Miramichi Memorials
            </h1>
          </Link>
          <RiverLine className="mx-auto mt-5 max-w-2xl" animate />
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
    </html>
  );
}

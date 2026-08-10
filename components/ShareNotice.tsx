"use client";

import { useState } from "react";

const secondaryBtn =
  "eyebrow inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--hairline)] bg-[var(--paper-raised)] px-4 py-2 no-underline transition-colors hover:border-[var(--river)]";

/** Share a notice: the device share sheet where available, otherwise copy the
 * link — plus Facebook, a story card for phone stories, and print/PDF, the
 * three ways these notices actually travel. */
export function ShareNotice({
  title,
  url,
  storyImagePath,
  variant,
}: {
  title: string;
  url: string;
  /** Route rendering the 1080×1920 story card (enables "Share to Story"). */
  storyImagePath?: string;
  variant: "compact" | "full";
}) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function share() {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // fall through to copying (user may have dismissed the sheet)
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setNote("Link copied — paste it in a message or post");
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  }

  /** Fetch the story card and hand it to the share sheet; on desktop (or
   * without file sharing) save it so it can be posted from the camera roll. */
  async function shareStory() {
    if (!storyImagePath || busy) return;
    setBusy(true);
    try {
      const res = await fetch(storyImagePath);
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const file = new File([blob], "memorial-story.png", {
        type: "image/png",
      });
      if (
        typeof navigator !== "undefined" &&
        navigator.canShare?.({ files: [file] })
      ) {
        try {
          await navigator.share({ files: [file], title });
        } catch {
          // dismissed the sheet — nothing to clean up
        }
        return;
      }
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = "memorial-story.png";
      a.click();
      URL.revokeObjectURL(href);
      setNote("Story card saved — post it to a story from your photos");
    } catch {
      setNote("The story card couldn't be made just now — try again shortly");
    } finally {
      setBusy(false);
    }
  }

  const facebook = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;

  if (variant === "compact") {
    return (
      <button
        type="button"
        onClick={share}
        className="eyebrow flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--hairline)] bg-[var(--paper-raised)] px-3.5 py-1.5 transition-colors hover:border-[var(--river)]"
      >
        <ShareIcon size={13} />
        {copied ? "Link copied" : "Share"}
      </button>
    );
  }

  return (
    <div className="no-print pt-8 text-center">
      <button
        type="button"
        onClick={share}
        className="display inline-flex cursor-pointer items-center gap-2.5 rounded-md border border-[var(--river)] bg-[var(--river)] px-7 py-3 text-lg !text-[var(--paper-raised)] transition-opacity hover:opacity-90"
      >
        <ShareIcon size={17} />
        {copied ? "Link copied" : "Share this notice"}
      </button>

      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-4">
        <a
          href={facebook}
          target="_blank"
          rel="noopener noreferrer"
          className={secondaryBtn}
        >
          <FacebookIcon size={14} />
          Share on Facebook
        </a>
        {storyImagePath && (
          <button
            type="button"
            onClick={shareStory}
            disabled={busy}
            className={`${secondaryBtn} disabled:opacity-60`}
          >
            <StoryIcon size={14} />
            {busy ? "Preparing…" : "Share to Story"}
          </button>
        )}
        <button
          type="button"
          onClick={() => window.print()}
          className={secondaryBtn}
        >
          <PrinterIcon size={14} />
          Print / PDF
        </button>
      </div>

      <p className="eyebrow pt-3">
        {note ??
          "The story card fits Instagram, Facebook and Snapchat stories"}
      </p>
    </div>
  );
}

function ShareIcon({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
      <path d="M16 6l-4-4-4 4" />
      <path d="M12 2v13" />
    </svg>
  );
}

function FacebookIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M13.5 21v-7h2.3l.45-3H13.5V9.1c0-.87.28-1.6 1.6-1.6h1.3V4.9c-.28-.04-1.2-.12-2.26-.12-2.24 0-3.79 1.37-3.79 3.9V11H8v3h2.35v7Z"
        fill="currentColor"
      />
    </svg>
  );
}

function StoryIcon({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M12 9.5v5" />
      <path d="M9.5 12h5" />
    </svg>
  );
}

function PrinterIcon({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 9V3h12v6" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="8" />
    </svg>
  );
}

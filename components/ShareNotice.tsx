"use client";

import { useState } from "react";

/** Share a notice: the device share sheet where available, otherwise copy the
 * link — plus a direct Facebook option, where these notices are most shared. */
export function ShareNotice({
  title,
  url,
  variant,
}: {
  title: string;
  url: string;
  variant: "compact" | "full";
}) {
  const [copied, setCopied] = useState(false);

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
      setTimeout(() => setCopied(false), 2500);
    } catch {}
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
    <div className="pt-8 text-center">
      <button
        type="button"
        onClick={share}
        className="display inline-flex cursor-pointer items-center gap-2.5 rounded-md border border-[var(--river)] bg-[var(--river)] px-7 py-3 text-lg !text-[var(--paper-raised)] transition-opacity hover:opacity-90"
      >
        <ShareIcon size={17} />
        {copied ? "Link copied" : "Share this notice"}
      </button>
      <p className="eyebrow pt-3">
        {copied ? (
          "Paste it in a message or post"
        ) : (
          <>
            or share on{" "}
            <a
              href={facebook}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Facebook
            </a>
          </>
        )}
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

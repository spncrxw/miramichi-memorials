"use client";

import { useEffect, useRef } from "react";

/**
 * A sideways-scrolling frame for a wide family tree. Without JavaScript it
 * simply scrolls; with it, the person the page is about starts in the middle
 * of the view instead of off to one side.
 */
export function TreeScroller({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = ref.current;
    const focus = frame?.querySelector<HTMLElement>("[data-tree-focus]");
    if (!frame || !focus || frame.scrollWidth <= frame.clientWidth) return;
    const f = focus.getBoundingClientRect();
    const c = frame.getBoundingClientRect();
    frame.scrollLeft += f.left + f.width / 2 - (c.left + c.width / 2);
  }, []);

  return (
    <div
      ref={ref}
      role="region"
      aria-label={label}
      tabIndex={0}
      className="overflow-x-auto overscroll-x-contain [overflow-anchor:none] rounded-md border border-[var(--hairline)] bg-[var(--paper)]/70 py-2"
    >
      {children}
    </div>
  );
}

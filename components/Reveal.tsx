"use client";

import { useEffect, useRef } from "react";

/**
 * Gently fades children in as they scroll into view. Progressive enhancement:
 * without JavaScript (or with reduced motion) everything is simply visible —
 * the CSS only hides elements when <html> carries the `js` class.
 */
export function Reveal({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    // Only animate items below the fold — anything already on screen was
    // visible before hydration and must not blink.
    const items = ([...root.children] as HTMLElement[]).filter(
      (el) => el.getBoundingClientRect().top > window.innerHeight
    );
    items.forEach((el, i) => {
      el.classList.add("reveal-item");
      el.style.transitionDelay = `${(i % 4) * 70}ms`;
    });
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            (e.target as HTMLElement).classList.add("in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px" }
    );
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [children]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

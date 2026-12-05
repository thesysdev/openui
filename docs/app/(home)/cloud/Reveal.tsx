"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/* Plays a block's entrance once it scrolls into view, as the benchmark
   charts' reveal does: the block is armed (data-reveal="armed") only once
   this runs, so without script, or with reduced motion, it simply shows. When
   a quarter of it is in view it flips to "in" and the stylesheet's
   transitions carry it there. */
export function Reveal({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    el.dataset.reveal = "armed";
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        /* Two frames, so the armed state is painted before the transition. */
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            el.dataset.reveal = "in";
          }),
        );
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";

/* Steps an index through `count` states, only while the element is on
   screen. `ms` is one hold time for every state, or one per state. With
   reduced motion it stays on the first state, so make that the one that
   reads on its own. */
export function useCycle<T extends HTMLElement>(count: number, ms: number | readonly number[]) {
  const ref = useRef<T>(null);
  const [index, setIndex] = useState(0);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || count < 2 || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([entry]) => setRunning(!!entry?.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [count]);

  const hold = typeof ms === "number" ? ms : (ms[index % ms.length] ?? 3000);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % count), hold);
    return () => window.clearTimeout(timer);
  }, [running, index, hold, count]);

  return [ref, index] as const;
}

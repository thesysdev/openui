"use client";

import { useEffect, useState } from "react";
import styles from "./landing.module.css";

/* The hero's one changing line: the provider's URL backs up to what the
   two share ("https://api."), then Gateway's types in and settles green.
   Then it holds, and starts over. With reduced motion it shows the
   result. */
const SHARED = "https://api.";
const FROM = "openai.com/v1";
const TO = "thesys.dev/v1";

type Phase = "from" | "deleting" | "typing" | "done";

const HOLD_FROM = 1800;
const DELETE_STEP = 35;
const TYPE_STEP = 70;
const HOLD_DONE = 3600;

export function BaseUrlLine() {
  const [phase, setPhase] = useState<Phase>("from");
  const [tail, setTail] = useState(FROM);

  useEffect(() => {
    let timer: number;
    const run = (fn: () => void, ms: number) => {
      timer = window.setTimeout(fn, ms);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (phase !== "done")
        run(() => {
          setTail(TO);
          setPhase("done");
        }, 0);
      return () => window.clearTimeout(timer);
    }
    if (phase === "from") run(() => setPhase("deleting"), HOLD_FROM);
    if (phase === "deleting") {
      if (tail.length) run(() => setTail((t) => t.slice(0, -1)), DELETE_STEP);
      else run(() => setPhase("typing"), 250);
    }
    if (phase === "typing") {
      if (tail.length < TO.length) run(() => setTail(TO.slice(0, tail.length + 1)), TYPE_STEP);
      else run(() => setPhase("done"), TYPE_STEP);
    }
    if (phase === "done")
      run(() => {
        setTail(FROM);
        setPhase("from");
      }, HOLD_DONE);
    return () => window.clearTimeout(timer);
  }, [phase, tail]);

  return (
    <span className={styles.codeLine} data-url={phase}>
      <span className={styles.codeSign} aria-hidden="true" />
      {"  "}
      <span data-kind="prop">baseURL</span>
      {": "}
      <span className={styles.url} data-kind="string">
        &quot;{SHARED}
        {tail}
        <span className={styles.caret} aria-hidden="true" />
        &quot;
      </span>
      {",\n"}
    </span>
  );
}

"use client";

import styles from "./RotatingWord.module.css";
import { useCycle } from "./useCycle";

/* A word in the hero title that takes turns with others. All the words sit
   in one grid cell, so the cell keeps the longest word's width and the line
   never reflows as they swap. The leaving word rises out as the next rises
   in. Screen readers get the full list once; with reduced motion the first
   word stays. */
export function RotatingWord({ words, ms = 2400 }: { words: readonly string[]; ms?: number }) {
  const [ref, index] = useCycle<HTMLSpanElement>(words.length, ms);
  const prev = (index - 1 + words.length) % words.length;
  return (
    <span ref={ref} className={styles.word}>
      <span className={styles.srOnly}>{words.join(", ")}</span>
      <span className={styles.stack} aria-hidden="true">
        {words.map((word, i) => (
          <span
            key={word}
            data-state={i === index ? "on" : i === prev && index !== prev ? "out" : undefined}
          >
            {word}
          </span>
        ))}
      </span>
    </span>
  );
}

"use client";

import clsx from "clsx";
import katex from "katex";
import { useEffect, useRef, useState } from "react";
import { mathStyles, names } from "./math.styles";

export interface MathBlockProps {
  /** A LaTeX formula, e.g. "E = mc^2". */
  tex: string;
  /** Sits in a line of text rather than on its own line. */
  inline?: boolean;
  /** While true, a formula that does not parse yet keeps showing the last one that did. */
  streaming?: boolean;
}

// KaTeX's stylesheet loads on first use, not at the top of this file: plain Node can't load one.
let sheet: Promise<void> | undefined;
let sheetLoaded = false;

const loadSheet = () =>
  (sheet ??= import("katex/dist/katex.min.css").then(
    () => {
      sheetLoaded = true;
    },
    () => {
      sheetLoaded = true;
    },
  ));

/** Whether a formula can show yet: without its sheet KaTeX draws every formula twice, unaligned. */
function useSheet() {
  const [ready, setReady] = useState(sheetLoaded);
  useEffect(() => {
    if (ready) return;
    let active = true;
    void loadSheet().then(() => {
      if (active) setReady(true);
    });
    return () => {
      active = false;
    };
  }, [ready]);
  return ready;
}

// "\frac" or "\beta" written with one backslash arrives as a form feed or backspace.
const unescapeControls = (tex: string) => tex.replace(/\f/g, "\\f").replace(/\x08/g, "\\b");

/** A LaTeX formula, rendered with KaTeX. */
export function MathBlock({ tex, inline, streaming }: MathBlockProps) {
  const ready = useSheet();
  const lastGood = useRef("");
  const render = (throwOnError: boolean) =>
    katex.renderToString(unescapeControls(tex), {
      displayMode: !inline,
      throwOnError,
      trust: false,
      strict: "ignore",
      output: "htmlAndMathml",
    });
  let html: string;
  try {
    html = lastGood.current = render(true);
  } catch {
    html = streaming ? lastGood.current : render(false);
  }
  const style = ready ? undefined : ({ visibility: "hidden" } as const);
  // KaTeX escapes its input and is configured without \href or \includegraphics.
  return inline ? (
    <span
      className={clsx(mathStyles.root, names.root)}
      style={style}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  ) : (
    <div
      className={clsx(mathStyles.root, names.root, mathStyles.block, names.block)}
      style={style}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

"use client";
import clsx from "clsx";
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

// Fetch the renderer and sheet together only when a formula mounts.
let renderer: typeof import("katex").default | undefined;
let loading: Promise<void> | undefined;
function useKatex() {
  const [ready, setReady] = useState(!!renderer);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (ready) return;
    let active = true;
    loading ??= Promise.all([
      import("katex"),
      import("katex/dist/katex.min.css").catch(() => undefined),
    ]).then(([module]) => {
      renderer = module.default;
    });
    void loading.then(
      () => {
        if (active) setReady(true);
      },
      () => {
        loading = undefined;
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [ready]);
  return { katex: ready ? renderer : undefined, failed };
}

// With one backslash, "\frac" arrives as a form feed and "rac", "\times" as a tab and "imes".
const LOST: Record<string, string> = { "\t": "t", "\n": "n", "\r": "r" };
const COMMANDS = new Set(
  (
    "times theta tau text to tan tanh top triangle tilde tfrac textbf textit textrm therefore " +
    "nu ne neq nabla not neg ni notin nleq ngeq nmid nexists nearrow nwarrow natural " +
    "rho right rangle rightarrow rfloor rceil rvert rVert"
  ).split(" "),
);
// A line break is only a lost "\n" when the formula shows other lost escapes or it can't be one.
const lostEscapes = (tex: string) =>
  /[\f\x08]/.test(tex) || [...tex.matchAll(/\t([a-zA-Z]+)/g)].some((m) => COMMANDS.has(`t${m[1]}`));
const unescapeControls = (tex: string) => {
  const lostElsewhere = lostEscapes(tex);
  return (
    tex
      .replace(/\f/g, "\\f")
      .replace(/\x08/g, "\\b")
      // A line break after "\\\\" is a real one.
      .replace(
        /(\\\\[ \t]*)?([\t\n\r])([a-zA-Z]+)/g,
        (all, row, lost, rest, at: number, whole: string) =>
          (row && lost !== "\t") ||
          (lost === "\n" && !lostElsewhere && at > 0 && !/[ \t]/.test(whole[at - 1]))
            ? all
            : COMMANDS.has(LOST[lost] + rest)
              ? `${row ?? ""}\\${LOST[lost]}${rest}`
              : all,
      )
  );
};

/** A LaTeX formula, rendered with KaTeX. */
export function MathBlock({ tex, inline, streaming }: MathBlockProps) {
  const { katex } = useKatex();
  const lastGood = useRef("");
  // Until KaTeX loads (and in static HTML, or if it fails) the formula reads as its source.
  if (!katex)
    return inline ? (
      <code>{tex}</code>
    ) : (
      <div>
        <code>{tex}</code>
      </div>
    );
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

  // KaTeX escapes its input and is configured without \href or \includegraphics.
  return inline ? (
    <span
      className={clsx(mathStyles.root, names.root)}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  ) : (
    <div
      className={clsx(mathStyles.root, names.root, mathStyles.block, names.block)}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

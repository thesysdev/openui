type Katex = typeof import("katex").default;

// Fetch the renderer and sheet together only when a formula mounts.
let renderer: Katex | undefined;
let loading: Promise<Katex> | undefined;

/** KaTeX, once it has loaded. */
export const loadedKatex = () => renderer;

/** Loads KaTeX. It rejects when that fails; the next formula tries again. */
export function loadKatex(): Promise<Katex> {
  loading ??= Promise.all([
    import("katex"),
    import("katex/dist/katex.min.css").catch(() => undefined),
  ]).then(
    ([module]) => (renderer = module.default),
    (error: unknown) => {
      loading = undefined;
      throw error;
    },
  );
  return loading;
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

/** A formula as KaTeX's HTML. KaTeX escapes its input, and without `trust` has no \\href or \\includegraphics. */
export const texToHtml = (katex: Katex, tex: string, inline: boolean, throwOnError: boolean) =>
  katex.renderToString(unescapeControls(tex), {
    displayMode: !inline,
    throwOnError,
    trust: false,
    strict: "ignore",
    output: "htmlAndMathml",
  });

/** Content on a model-chosen raw colour, which doesn't follow the theme. */
import { css } from "@openuidev/react-components";
import type { CSSProperties } from "react";
import { isColorToken } from "./props";
import { tokens } from "./tokens";

// Solid ink backgrounds are dark in light mode and light in dark mode. ThemeProvider sets
// color-scheme, so light-dark() picks the readable text for the mode the answer renders in.
// The background is restated from the theme's text color: the kit's ink variables, which the
// token reads, are switched on this element for the text inside.
const INK_TOKENS: Record<string, number> = { ink: 100, muted: 60, faint: 60 };
const ON_INK = { ink: "light-dark(#ffffff, #0d0d0d)", onInk: "light-dark(#0d0d0d, #ffffff)" };
const THEME_INK = "var(--_openui-intelligent-theme-ink)";
// Chart tokens are fixed colors; text is picked against their defaults.
const CHART_TOKENS: Record<string, string> = {
  chart1: "#0285ff",
  chart2: "#00a67d",
  chart3: "#8b5cf6",
  chart4: "#f4a340",
  chart5: "#e46d91",
  chart6: "#4b9ca6",
};

/** A named CSS color ("rebeccapurple") as hex, read through a canvas. Undefined on the server. */
function namedToHex(name: string): string | undefined {
  if (!/^[a-z]+$/i.test(name) || typeof document === "undefined") return undefined;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return undefined;
  ctx.fillStyle = "#010203";
  ctx.fillStyle = name;
  const out = ctx.fillStyle;
  // Translucent colors ("transparent") come back as rgba(): they show the page, so leave them.
  return typeof out === "string" && out.startsWith("#") && out !== "#010203" ? out : undefined;
}

/**
 * Text color for a model-chosen CSS color background (hex, rgb or a named color). Raw colors
 * do not follow the theme, so text on them is set dark or light to stay legible.
 */
function contrastOn(background: string): string | undefined {
  let rgb: number[] | null = null;
  const value = CHART_TOKENS[background] ?? namedToHex(background.trim()) ?? background.trim();
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, "$&$&") : hex[1];
    rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  } else {
    const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(value);
    if (m) rgb = [m[1], m[2], m[3]].map(Number);
  }
  if (!rgb) return undefined;
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  // Choose whichever of black and white has the greater WCAG contrast.
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05) ? "#000000" : "#ffffff";
}

/** A selected tile's tick, drawn in the color that sits on ink: white on dark ink, dark on light. */
const tick = (stroke: string) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' fill='none' stroke='${stroke}' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 6.2l2.3 2.3 4.7-5'/%3E%3C/svg%3E")`;

/** The selected tile's tick on the page's ink: white on light mode's dark ink, dark on dark mode's. */
export const checkIcon = (mode: "light" | "dark") => tick(mode === "dark" ? "%23171717" : "white");

/**
 * Style for content on a raw-color background: text tokens switch to the readable color. What sits on
 * ink (a solid button's label, a selected tile's tick) switches with it, or it would keep the page
 * theme's color and vanish: dark on dark in dark mode.
 */
export function onColor(background: unknown): CSSProperties {
  if (typeof background !== "string") return {};
  if (background in INK_TOKENS)
    return {
      ...inkVars(ON_INK.ink, ON_INK.onInk),
      ...tileVars(),
      background: `color-mix(in srgb, ${THEME_INK} ${INK_TOKENS[background]}%, transparent)`,
    };
  if (isColorToken(background) && !(background in CHART_TOKENS)) return {};
  const ink = contrastOn(background);
  if (!ink) return {};
  const darkInk = ink !== "#ffffff";
  return {
    ...inkVars(ink, darkInk ? "#ffffff" : "#0d0d0d"),
    ...tileVars(background in CHART_TOKENS ? background : undefined, ink),
    // A colour leaves no room for dimmer text: secondary text is as strong as the rest.
    "--openui-intelligent-muted": ink,
    "--openui-intelligent-faint": ink,
    "--_openui-intelligent-placeholder": `color-mix(in srgb, ${ink} 60%, transparent)`,
    "--_openui-intelligent-pressable-check-icon": tick(darkInk ? "white" : "%230d0d0d"),
  } as CSSProperties;
}

/** A chart color on its own tile takes the tile's text color; on any other fill, its bright self. */
const tileVars = (chart?: string, ink?: string): CSSProperties =>
  Object.fromEntries(
    Object.keys(CHART_TOKENS).flatMap((c) => [
      [`--_openui-intelligent-tile-${c}`, c === chart ? ink : "initial"],
      [`--_openui-intelligent-fill-${c}`, tokens[c as keyof typeof tokens]],
    ]),
  ) as CSSProperties;
const TILE_RESET = Object.keys(CHART_TOKENS)
  .map((c) => `--_openui-intelligent-tile-${c}: initial; --_openui-intelligent-fill-${c}: initial;`)
  .join(" ");

const inkMix = (percent: number) =>
  `color-mix(in srgb, var(--openui-intelligent-ink) ${percent}%, transparent)`;
const THEME = {
  ink: "var(--_openui-intelligent-theme-ink)",
  muted: "var(--_openui-intelligent-theme-muted)",
};
const THEME_TINT = `color-mix(in srgb, ${THEME.ink} 6%, transparent)`;
const PLACEHOLDER =
  "var(--_openui-intelligent-placeholder, var(--openui-text-neutral-secondary, oklch(0.097 0 0 / 0.6)))";
// A Badge's own tint (neutral when it has no tone), laid over the page's fill.
const BADGE_FILL = `var(--_openui-intelligent-badge-fill, ${tokens.badgeNeutralSoft})`;

/** react-components' parts read the switched text; parts that keep the page fill keep its text. */
const onColorContent = css`
  --_openui-intelligent-theme-ink: var(--openui-text-neutral-primary, oklch(0.097 0 0));
  --_openui-intelligent-theme-muted: var(--openui-text-neutral-secondary, oklch(0.097 0 0 / 0.6));
  & * {
    --_openui-intelligent-theme-ink: inherit;
    --_openui-intelligent-theme-muted: inherit;
  }
  & > * {
    --openui-text-neutral-primary: var(--openui-intelligent-ink);
    --openui-text-neutral-secondary: var(--openui-intelligent-muted);
  }
  & .openui-intelligent-button--variant-outline {
    --openui-text-neutral-primary: ${THEME.ink};
  }
  & .openui-intelligent-button--variant-outline.openui-button:disabled {
    color: ${THEME.ink};
    opacity: 0.85;
  }
  /* Its label keeps the page's ink, so hover and press tint its own fill, not the colour behind. */
  & .openui-intelligent-button--variant-outline.openui-button:hover:not(:disabled) {
    background: linear-gradient(${THEME_TINT}, ${THEME_TINT}), ${tokens.canvas};
  }
  & .openui-intelligent-button--variant-outline.openui-button:active:not(:disabled) {
    background: linear-gradient(${THEME_TINT}, ${THEME_TINT}), ${tokens.canvas};
  }
  /* Secondary text is full strength on a colour; a placeholder stays dimmer than what is typed. */
  & input::placeholder {
    color: ${PLACEHOLDER};
  }
  & textarea::placeholder {
    color: ${PLACEHOLDER};
  }
  & .openui-intelligent-segmented-control-option[aria-checked="true"] {
    --_openui-intelligent-segment-fill: ${tokens.canvas};
    --openui-intelligent-ink: ${THEME.ink};
    --openui-text-neutral-primary: ${THEME.ink};
  }
  & .openui-intelligent-flashcard-face--side-front {
    color: ${THEME.ink};
    --openui-intelligent-ink: ${THEME.ink};
    --openui-intelligent-muted: ${THEME.muted};
    --openui-intelligent-faint: ${THEME.muted};
    --openui-intelligent-on-ink: var(--openui-foreground, oklch(0.994 0 89.876));
    --openui-text-neutral-primary: ${THEME.ink};
    --openui-text-neutral-secondary: ${THEME.muted};
  }
  & .openui-intelligent-card {
    ${TILE_RESET}
  }
  & .openui-intelligent-flashcard-face {
    ${TILE_RESET}
  }
  & .openui-intelligent-badge.openui-tag {
    --openui-intelligent-ink: ${THEME.ink};
    background: linear-gradient(${BADGE_FILL}, ${BADGE_FILL}), ${tokens.canvas};
  }
`;

/** On an ink fill, fields and tables also take their borders and fills from the switched ink. */
const inkContent = css`
  & > * {
    --openui-text-neutral-tertiary: ${inkMix(20)};
    --openui-border-default: ${inkMix(6)};
    --openui-border-interactive: ${inkMix(12)};
    --openui-border-interactive-emphasis: ${inkMix(30)};
    --openui-sunk: ${inkMix(4)};
    --openui-highlight-subtle: ${inkMix(2)};
    --openui-highlight: ${inkMix(4)};
  }
`;

/** Classes for a box on a background (with `onColor` for its style). */
export function onColorClass(background: unknown): string[] | undefined {
  if (typeof background !== "string") return undefined;
  if (background in INK_TOKENS) return [onColorContent, inkContent];
  if (isColorToken(background) && !(background in CHART_TOKENS)) return undefined;
  return contrastOn(background) ? [onColorContent] : undefined;
}

/** Text variables on a background; `onColorClass` hands them to react-components' parts. */
function inkVars(ink: string, onInk: string): CSSProperties {
  return {
    color: ink,
    "--openui-intelligent-ink": ink,
    "--openui-intelligent-muted": `color-mix(in srgb, ${ink} 72%, transparent)`,
    "--openui-intelligent-faint": `color-mix(in srgb, ${ink} 55%, transparent)`,
    "--openui-intelligent-on-ink": onInk,
  } as CSSProperties;
}

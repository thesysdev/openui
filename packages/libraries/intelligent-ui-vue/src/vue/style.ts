import type { CSSProperties } from "../common/css";

// Properties that take a plain number: React's list, without the names only old browsers used.
const UNITLESS = new Set(
  (
    "animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth " +
    "boxFlex boxFlexGroup boxOrdinalGroup columnCount columns flex flexGrow flexPositive " +
    "flexShrink flexNegative flexOrder gridArea gridRow gridRowEnd gridRowSpan gridRowStart " +
    "gridColumn gridColumnEnd gridColumnSpan gridColumnStart fontWeight lineClamp lineHeight " +
    "opacity order orphans scale tabSize widows zIndex zoom fillOpacity floodOpacity stopOpacity " +
    "strokeDasharray strokeDashoffset strokeMiterlimit strokeOpacity strokeWidth " +
    "WebkitLineClamp WebkitBoxFlex WebkitBoxOrdinalGroup WebkitFlex WebkitFlexGrow WebkitFlexShrink"
  ).split(" "),
);

/** "strokeWidth" as "stroke-width", and "WebkitLineClamp" as "-webkit-line-clamp". */
const hyphenated = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/**
 * Inline styles with React's meaning: a number is in px where the property is a length. Vue would
 * drop it. The names are CSS's own, since Vue's server writes "WebkitLineClamp" as
 * "webkit-line-clamp", which no browser knows.
 */
export function style(css: CSSProperties): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(css)) {
    if (value === undefined || value === null || value === "") continue;
    // A browser ignores these from React, which sets each property. Vue would make them important.
    if (typeof value === "string" && /!\s*important\s*$/i.test(value)) continue;
    out[name.startsWith("--") ? name : hyphenated(name)] =
      typeof value === "number" && value !== 0 && !UNITLESS.has(name) && !name.startsWith("--")
        ? `${value}px`
        : String(value);
  }
  return out;
}

// SVG attributes written in camel case in SVG itself; every other one has hyphens.
const CAMEL_CASE = new Set(["viewBox", "preserveAspectRatio"]);

/**
 * SVG attributes from React's names: `strokeWidth` is `stroke-width`. Vue writes a name as it is,
 * and SVG ignores it. Vue also writes a function out as text, where React leaves it out: a color
 * called "constructor" finds one in any lookup table.
 */
export const svgAttributes = (attributes: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(attributes)
      .filter(([, value]) => typeof value === "string" || typeof value === "number")
      .map(([name, value]) => [CAMEL_CASE.has(name) ? name : hyphenated(name), value]),
  );

import type { Theme as BaseTheme } from "../../react-components";
import type { IntelligentTheme } from "./defaultThemes";

const PREFIX = "intelligent";

// The same conversion as for OpenUI's own keys, so `intelligentChart1` → `--openui-intelligent-chart-1`.
const camelToKebab = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])([A-Z])/g, "$1-$2")
    .replace(/([a-z])(\d)/g, "$1-$2")
    .toLowerCase();

/** Splits a theme into OpenUI's keys and the library's `intelligent*` keys. */
export function splitTheme(theme: object) {
  const components: Record<string, unknown> = {};
  const intelligent: Record<string, string> = {};
  for (const [key, value] of Object.entries(theme)) {
    if (key.startsWith(PREFIX) && key.length > PREFIX.length) {
      if (typeof value === "string") intelligent[key] = value;
    } else components[key] = value;
  }
  return { components: components as BaseTheme, intelligent: intelligent as IntelligentTheme };
}

/** The library's keys as CSS variables. */
export const cssVars = (theme: IntelligentTheme) =>
  Object.entries(theme)
    .filter(([, value]) => typeof value === "string")
    .map(([key, value]) => `--openui-${camelToKebab(key)}: ${value};`)
    .join(" ");

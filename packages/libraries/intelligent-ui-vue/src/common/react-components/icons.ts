/**
 * Finds a lucide icon by the names a model writes, as react-components' icon catalog does. That one
 * is built on lucide-react; this one on lucide, which has the same drawings and no React.
 */
import { getFallbackIconName } from "./components/_shared/icons/categoryFallbacks";
import { toKebabIconCandidates } from "./components/_shared/icons/iconNames";
import { aliases, icons } from "./lucideIcons";

/** An icon's drawing: SVG tags with their attributes. */
export type IconDrawing = [tag: string, attributes: Record<string, string | number>][];
export interface LoadedIcon {
  className: string;
  drawing: IconDrawing;
}

const own = (map: object, name: string) => Object.prototype.hasOwnProperty.call(map, name);
const exact = (name: string) =>
  own(icons, name) ? name : own(aliases, name) ? aliases[name] : undefined;

/** Exact icon names only, for slots that can also contain literal text. */
export const isLucideIconName = (name: string) => exact(name) !== undefined;

/** "map-pin" and "pin-map" are the same words. */
const words = (name: string) =>
  name
    .trim()
    .split("-")
    .filter((word) => word.length > 0)
    .sort()
    .join("-");
let byWords: Map<string, string> | undefined;
function inAnyOrder(name: string) {
  if (!byWords) {
    byWords = new Map();
    // Of two names with the same words the last wins. The catalog lists an icon, then its older names.
    const older = Object.entries(aliases);
    for (const icon of Object.keys(icons)) {
      byWords.set(words(icon), icon);
      for (const [alias, now] of older) if (now === icon) byWords.set(words(alias), icon);
    }
  }
  return byWords.get(words(name));
}
const find = (name: string) => exact(name) ?? inAnyOrder(name);

/** The icon a name stands for: as written, in kebab case, or else by its first words. */
export function iconName(name: string): string | undefined {
  const candidates = toKebabIconCandidates(name);
  for (const candidate of [name, ...candidates]) {
    const icon = find(candidate);
    if (icon) return icon;
  }
  const parts = (candidates[0] ?? name).split("-");
  for (let length = parts.length; length > 0; length--) {
    const icon = find(parts.slice(0, length).join("-"));
    if (icon) return icon;
  }
  return undefined;
}

// lucide-react names each icon's class twice where its own conversion changes the name.
const pascal = (name: string) => name.replace(/(?:^|-)(\w)/g, (_, letter) => letter.toUpperCase());
const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
const classOf = (icon: string) =>
  [...new Set(["lucide", `lucide-${kebab(pascal(icon))}`, `lucide-${icon}`])].join(" ");

const loaded = new Map<string, LoadedIcon>();

/** The icon already loaded under this name. */
export const loadedIcon = (name: string) => loaded.get(name);

async function load(name: string): Promise<LoadedIcon | undefined> {
  if (loaded.has(name)) return loaded.get(name);
  const icon = iconName(name);
  if (!icon) return undefined;
  try {
    const module = await icons[icon]();
    const found = { className: classOf(icon), drawing: module.default as IconDrawing };
    loaded.set(name, found);
    return found;
  } catch {
    return undefined;
  }
}

/** Loads the icon a name stands for, or the fallback icon when there is none. */
export const loadIcon = async (name: string) =>
  (await load(name)) ?? (await load(getFallbackIconName()));

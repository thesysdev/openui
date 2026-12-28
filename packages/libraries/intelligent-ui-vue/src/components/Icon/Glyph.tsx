import { clsx } from "clsx";
import { iconStyles, names } from "../../common/components/Icon/icon.styles";
import { LucideIcon } from "./LucideIcon";

/**
 * A lucide icon by name, loaded on first use. "MapPin", "map_pin" and "map pin" all mean "map-pin";
 * a name it can't match draws the fallback icon.
 */
export const glyph = (name: unknown, size: number, className?: string) =>
  typeof name === "string" && name.trim() ? (
    <LucideIcon
      name={name}
      size={size}
      iconClass={clsx(iconStyles.glyph, names.glyph, className)}
    />
  ) : null;

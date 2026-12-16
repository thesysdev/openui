import clsx from "clsx";
import { forwardRef, type HTMLAttributes } from "react";
import { type Color, fgText } from "../../shared/props";
import { Glyph } from "./Glyph";
import { iconStyles, names } from "./icon.styles";

export interface IconProps extends Omit<HTMLAttributes<HTMLSpanElement>, "color"> {
  /** A lucide icon name, e.g. "map-pin". */
  name: string;
  size?: "sm" | "md" | "lg" | "xl";
  color?: Color;
}

const ICON_SIZE = { sm: 14, md: 18, lg: 24, xl: 32 } as const;

/** A lucide icon by name. */
const Icon = forwardRef<HTMLSpanElement, IconProps>(
  ({ name, size, color, className, style, ...rest }, ref) => {
    const px = ICON_SIZE[size ?? "md"] ?? 18;
    // The span holds the icon's room while it loads.
    return (
      <span
        ref={ref}
        className={clsx(iconStyles.root, names.root, className)}
        style={{ color: fgText(color), width: px, height: px, ...style }}
        {...rest}
      >
        <Glyph name={name} size={px} />
      </span>
    );
  },
);

Icon.displayName = "Icon";

export { Icon };

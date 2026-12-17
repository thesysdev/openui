import clsx from "clsx";
import { forwardRef, type HTMLAttributes } from "react";
import { autoDir } from "../../shared/dir";
import { type Color, fgText } from "../../shared/props";
import { names, titleStyles } from "./title.styles";

export interface TitleProps extends Omit<HTMLAttributes<HTMLDivElement>, "color"> {
  /** md for a card title, lg for a section, 2xl for a big number. */
  size?: "sm" | "md" | "lg" | "xl" | "2xl" | "3xl";
  color?: Color;
}

const HEADING_LEVEL: Record<string, number> = { "3xl": 1, "2xl": 2, xl: 2, lg: 2, md: 3, sm: 4 };

/** A heading; its level follows its size. */
const Title = forwardRef<HTMLDivElement, TitleProps>(
  ({ size, color, className, style, children, ...rest }, ref) => {
    const sizeName = size ?? "md";
    return (
      <div
        ref={ref}
        dir={autoDir(children)}
        role="heading"
        aria-level={HEADING_LEVEL[sizeName] ?? 3}
        className={clsx(
          titleStyles.root,
          names.root,
          titleStyles.size[sizeName],
          names.size[sizeName],
          className,
        )}
        style={{ color: fgText(color), ...style }}
        {...rest}
      >
        {children}
      </div>
    );
  },
);

Title.displayName = "Title";

export { Title };

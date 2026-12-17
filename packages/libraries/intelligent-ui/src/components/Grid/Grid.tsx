import clsx from "clsx";
import { forwardRef, type HTMLAttributes } from "react";
import { space } from "../../shared/props";
import { gridStyles, names } from "./grid.styles";

export interface GridProps extends HTMLAttributes<HTMLDivElement> {
  /** Equal columns, 1 to 12 (default 2). */
  columns?: number;
  /** Space between cells in 4px steps (default 12px). */
  gap?: number;
  /** In px: columns drop on narrow screens so none is narrower. */
  minChildWidth?: number;
}

/** Equal columns; with minChildWidth, columns drop on narrow screens. */
const Grid = forwardRef<HTMLDivElement, GridProps>(
  (
    { columns: columnsProp, gap: gapProp, minChildWidth, className, style, children, ...rest },
    ref,
  ) => {
    const columns = Math.min(12, Math.max(1, Math.round(columnsProp ?? 2)));
    const gap = space(gapProp) ?? "12px";
    // At most `columns` columns, each at least minChildWidth wide.
    const floor = minChildWidth
      ? `${Math.max(0, minChildWidth)}px`
      : "var(--_openui-intelligent-grid-min, 0px)";
    const min = `max(${floor}, (100% - ${columns - 1} * ${gap}) / ${columns})`;
    return (
      <div
        ref={ref}
        className={clsx(gridStyles.root, names.root, className)}
        style={{
          gap,
          gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${min}), 1fr))`,
          ...style,
        }}
        {...rest}
      >
        {children}
      </div>
    );
  },
);

Grid.displayName = "Grid";

export { Grid };

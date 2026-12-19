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
    // Columns drop only below a floor: minChildWidth, or 240px for labelled drawings (in the styles).
    const fill = (floor: string) =>
      `repeat(auto-fill, minmax(min(100%, max(${floor}, (100% - ${columns - 1} * ${gap}) / ${columns})), 1fr))`;
    const fixed = `repeat(${columns}, minmax(0, 1fr))`;
    const template = minChildWidth
      ? { gridTemplateColumns: fill(`${Math.max(0, minChildWidth)}px`) }
      : {
          "--_openui-intelligent-grid-fixed": fixed,
          "--_openui-intelligent-grid-fill": fill("240px"),
        };
    return (
      <div
        ref={ref}
        className={clsx(gridStyles.root, names.root, className)}
        style={{ gap, ...template, ...style }}
        {...rest}
      >
        {children}
      </div>
    );
  },
);

Grid.displayName = "Grid";

export { Grid };

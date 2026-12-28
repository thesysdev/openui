import { clsx } from "clsx";
import type { VNodeChild } from "vue";
import { gridStyles, names } from "../../common/components/Grid/grid.styles";
import { space } from "../../common/shared/props";
import { style } from "../../vue/style";

export interface GridProps {
  /** Equal columns, 1 to 12 (default 2). */
  columns?: number;
  /** Space between cells in 4px steps (default 12px). */
  gap?: number;
  /** In px: columns drop on narrow screens so none is narrower. */
  minChildWidth?: number;
}

/** Equal columns; with minChildWidth, columns drop on narrow screens. */
export function grid({ minChildWidth, ...props }: GridProps, children: VNodeChild) {
  const columns = Math.min(12, Math.max(1, Math.round(props.columns ?? 2)));
  const gap = space(props.gap) ?? "12px";
  // Columns drop only below a floor: minChildWidth, or 240px for labelled drawings (in the styles).
  const fill = (floor: string) =>
    `repeat(auto-fill, minmax(min(100%, max(${floor}, (100% - ${columns - 1} * ${gap}) / ${columns})), 1fr))`;
  const template = minChildWidth
    ? { gridTemplateColumns: fill(`${Math.max(0, minChildWidth)}px`) }
    : {
        "--_openui-intelligent-grid-fixed": `repeat(${columns}, minmax(0, 1fr))`,
        "--_openui-intelligent-grid-fill": fill("240px"),
      };
  return (
    <div class={clsx(gridStyles.root, names.root)} style={style({ gap, ...template })}>
      {children}
    </div>
  );
}

import { clsx } from "clsx";
import type { VNodeChild } from "vue";
import { names, rowStyles } from "../../common/components/Row/row.styles";
import { flexStyle, type Align, type Justify } from "../../common/shared/props";
import { style } from "../../vue/style";

export interface RowProps {
  /** Space between children in 4px steps. */
  gap?: number;
  align?: Align;
  justify?: Justify;
  wrap?: boolean;
  /** Numbered markers with dividers between them, which join the markers as lines. */
  steps?: boolean;
}

/** Horizontal layout; items are vertically centered. */
export const row = ({ steps, ...layout }: RowProps, children: VNodeChild) => (
  <div
    data-steps={steps || undefined}
    class={clsx(rowStyles.root, names.root)}
    style={style(flexStyle(layout))}
  >
    {children}
  </div>
);

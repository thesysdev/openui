import { clsx } from "clsx";
import type { VNodeChild } from "vue";
import { names } from "../../common/components/Box/box.styles";
import { names as colNames, colStyles } from "../../common/components/Col/col.styles";
import { names as rowNames, rowStyles } from "../../common/components/Row/row.styles";
import { onColor, onColorClass } from "../../common/shared/color";
import { names as flowNames, flowStyles } from "../../common/shared/flow.styles";
import {
  bg,
  flexStyle,
  radius as radiusOf,
  size,
  space,
  type Align,
  type Color,
  type Justify,
  type Length,
  type Radius,
} from "../../common/shared/props";
import { tokens } from "../../common/shared/tokens";
import { style } from "../../vue/style";

export interface BoxProps {
  /** A column (the default) or a row. */
  direction?: "row" | "col";
  /** Space between children in 4px steps. */
  gap?: number;
  /** Padding in 4px steps. */
  padding?: number;
  /** A color token or CSS color; status tokens become their soft tints. */
  background?: Color;
  /** Also clips the content. */
  radius?: Radius;
  border?: boolean;
  width?: Length;
  height?: Length;
  /** Grow factor inside a Row or Col. */
  flex?: number;
  align?: Align;
  justify?: Justify;
  wrap?: boolean;
}

/** Flex container, a column by default. */
export function box(props: BoxProps, children: VNodeChild) {
  const { direction, gap, padding, background, radius, border } = props;
  const { width, height, flex, align, justify, wrap } = props;
  const isRow = direction === "row";
  return (
    <div
      class={clsx(
        names.root,
        flex != null && names.flex,
        flex == null && typeof width === "number" && names.fixed,
        isRow ? [rowStyles.root, rowNames.root] : [colStyles.root, colNames.root],
        !isRow && align === "center" && colNames.center,
        !isRow && align === "end" && colNames.end,
        !isRow && gap == null && [flowStyles.root, flowNames.root],
        onColorClass(background),
      )}
      style={style({
        ...flexStyle({ gap, align, justify, wrap }, !isRow),
        boxSizing: "border-box",
        padding: space(padding),
        background: bg(background),
        ...onColor(background),
        borderRadius: radiusOf(radius),
        overflow: radius !== undefined ? "clip" : undefined,
        border: border ? `1px solid ${tokens.border}` : undefined,
        width: size(width),
        height: size(height),
        // null, like an omitted argument, means no flex.
        // A width in px is meant: a Row with long text beside it must not squeeze it.
        flex:
          flex != null
            ? `${Math.max(0, flex)} 1 0%`
            : typeof width === "number"
              ? "0 0 auto"
              : undefined,
      })}
    >
      {children}
    </div>
  );
}

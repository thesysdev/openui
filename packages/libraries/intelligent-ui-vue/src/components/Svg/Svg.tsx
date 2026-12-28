import { clsx } from "clsx";
import { defineComponent, inject, provide, type InjectionKey, type PropType } from "vue";
import { names, svgStyles } from "../../common/components/Svg/svg.styles";
import { drawingSize } from "../../common/lib/Svg/shapes";
import { size, type Length } from "../../common/shared/props";
import { text } from "../../vue/props";
import { style } from "../../vue/style";

const IN_SVG: InjectionKey<boolean> = Symbol("intelligent-ui-svg");

/** Whether a shape is inside an Svg. A shape outside one draws in its own small drawing instead. */
export const useInSvg = () => inject(IN_SVG, false);

const length = [Number, String] as PropType<Length | null>;

/** A drawing that scales to its width. */
export const Svg = defineComponent({
  name: "Svg",
  props: {
    /** "minX minY width height", e.g. "0 0 240 160". */
    viewBox: text(),
    /** What the drawing shows, read by screen readers. Without one, the drawing is hidden from them. */
    label: text(),
    /** Without one, the drawing fills its column, up to 1.5x the viewBox (at least 280px). */
    width: length,
    height: length,
  },
  setup(props, { slots }) {
    provide(IN_SVG, true);
    return () => {
      const { viewBox, maxWidth } = drawingSize(props.viewBox, props.width);
      const label = props.label?.trim();
      return (
        <svg
          class={clsx(svgStyles.root, names.root)}
          viewBox={viewBox}
          style={style({
            width: size(props.width) ?? "100%",
            maxWidth,
            height: size(props.height),
          })}
          {...(label
            ? { role: "img", "aria-label": label }
            : { "aria-hidden": "true", focusable: "false" })}
          preserveAspectRatio="xMidYMid meet"
        >
          {slots.default?.()}
        </svg>
      );
    };
  },
});

import { clsx } from "clsx";
import { defineComponent } from "vue";
import { colStyles, names } from "../../common/components/Col/col.styles";
import { names as flowNames, flowStyles } from "../../common/shared/flow.styles";
import { flexStyle, type Align, type Justify } from "../../common/shared/props";
import { optionalBoolean, text } from "../../vue/props";
import { style } from "../../vue/style";

/** Vertical layout. */
export const Col = defineComponent({
  name: "Col",
  props: {
    /** Space between children in 4px steps. Without one, blocks are spaced like an article. */
    gap: Number,
    align: text<Align>(),
    justify: text<Justify>(),
    wrap: optionalBoolean,
  },
  setup(props, { slots }) {
    return () => {
      const gap = props.gap ?? undefined;
      const align = props.align ?? undefined;
      const justify = props.justify ?? undefined;
      const wrap = props.wrap ?? undefined;
      return (
        <div
          class={clsx(
            colStyles.root,
            names.root,
            align === "center" && names.center,
            align === "end" && names.end,
            gap === undefined && [flowStyles.root, flowNames.root],
          )}
          style={style(flexStyle({ gap, align, justify, wrap }, true))}
        >
          {slots.default?.()}
        </div>
      );
    };
  },
});

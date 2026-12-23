import { clsx } from "clsx";
import { defineComponent, h, type VNodeChild } from "vue";
import { names, textStyles } from "../../common/components/Text/text.styles";
import { fgText } from "../../common/shared/props";
import { optionalBoolean, text } from "../../vue/props";
import { style } from "../../vue/style";

/** A paragraph. */
export const Text = defineComponent({
  name: "Text",
  props: {
    /** The direction of its words, from `autoDir`. */
    dir: String,
    size: text<"xs" | "sm" | "md" | "lg">(),
    color: text(),
    weight: text<"normal" | "medium" | "semibold">(),
    italic: optionalBoolean,
    lineThrough: optionalBoolean,
    tabularNums: optionalBoolean,
    /** Clamps the paragraph to this many lines. */
    maxLines: Number,
    /** Holds block components (a Badge, a Math): a div, since a paragraph can't contain them. */
    block: optionalBoolean,
  },
  setup(props, { slots }) {
    return () => {
      const { size, color, weight, italic, lineThrough, tabularNums, maxLines } = props;
      const lines = maxLines && maxLines > 0 ? Math.round(maxLines) : undefined;
      return h(
        props.block ? "div" : "p",
        {
          dir: props.dir,
          class: clsx(
            textStyles.root,
            names.root,
            size ? [textStyles.size[size], names.size[size]] : names.size.default,
            weight && [textStyles.weight[weight], names.weight[weight]],
            lines && [lines === 1 ? textStyles.singleLine : textStyles.clamp, names.clamp],
          ),
          style: style({
            color: fgText(color),
            fontStyle: italic ? "italic" : undefined,
            textDecoration: lineThrough ? "line-through" : undefined,
            fontVariantNumeric: tabularNums ? "tabular-nums" : undefined,
            WebkitLineClamp: lines === 1 ? undefined : lines,
          }),
        },
        slots.default?.(),
      );
    };
  },
});

/** Holds a component (an Icon, a Badge, a Math) in a line of Text, aligned with the words. */
export const textInline = (content: VNodeChild, key: string | number) => (
  <span key={key} class={clsx(textStyles.inline, names.inline)}>
    {content}
  </span>
);

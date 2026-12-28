import { clsx } from "clsx";
import { defineComponent } from "vue";
import { buttonStyles, names } from "../../common/components/Button/button.styles";
import { baseButton } from "../../common/react-components";
import { optionalBoolean, text } from "../../vue/props";
import { glyph } from "../Icon/Glyph";

const VARIANT = {
  solid: "primary",
  outline: "secondary",
  soft: "tertiary",
  ghost: "tertiary",
} as const;

const SIZE = { sm: "small", md: "medium", lg: "large" } as const;

/**
 * OpenUI's button with the Intelligent UI look. solid, outline, soft and ghost are its primary,
 * secondary, tertiary and tertiary. Timer's buttons and SegmentedControl's options are this
 * Button too.
 */
export const Button = defineComponent({
  name: "Button",
  props: {
    variant: text<keyof typeof VARIANT>(),
    size: text<keyof typeof SIZE>(),
    color: text<"primary" | "danger" | "success">(),
    /** A lucide icon name, shown before the label. */
    icon: text(),
    /** Fills the width of its column. */
    block: optionalBoolean,
    disabled: optionalBoolean,
  },
  emits: { click: (_: MouseEvent) => true },
  setup(props, { slots, emit }) {
    const { buttonStyles: base, names: baseNames } = baseButton;
    return () => {
      const variant = props.variant ?? "solid";
      const size = props.size ?? "md";
      const { color } = props;
      // Half a word while it streams in, such as "so", has OpenUI's default look.
      const baseVariant = VARIANT[variant] ?? "primary";
      const baseSize = SIZE[size] ?? "medium";
      return (
        <button
          type="button"
          disabled={!!props.disabled}
          onClick={(event) => emit("click", event)}
          class={clsx(
            base.root,
            base.variant[baseVariant],
            base.size[baseSize],
            base.tone.default,
            baseNames.root,
            baseNames.variant[baseVariant],
            baseNames.size[baseSize],
            baseNames.tone.default,
            buttonStyles.root,
            names.root,
            buttonStyles.size[size],
            names.size[size],
            buttonStyles.variant[variant],
            names.variant[variant],
            color && color !== "primary" && [buttonStyles.color[color], names.color[color]],
            props.block && [buttonStyles.block, names.block],
          )}
        >
          {props.icon ? (
            <span class={clsx(base.icon, baseNames.icon)}>
              {glyph(props.icon, size === "sm" ? 14 : 16, clsx(buttonStyles.icon, names.icon))}
            </span>
          ) : null}
          {slots.default?.()}
        </button>
      );
    };
  },
});

import { clsx } from "clsx";
import type { ButtonHTMLAttributes, VNodeChild } from "vue";
import { baseButton } from "../../common/react-components";

const { buttonStyles: styles, names } = baseButton;

/** OpenUI's small button as it comes, for the parts of a chart. */
export const smallButton = (
  {
    variant,
    className,
    label,
    iconRight,
  }: {
    variant: "secondary" | "tertiary";
    className: string;
    label: string;
    iconRight?: VNodeChild;
  },
  attributes: ButtonHTMLAttributes,
) => (
  <button
    class={clsx(
      styles.root,
      styles.variant[variant],
      styles.size.small,
      styles.tone.default,
      names.root,
      names.variant[variant],
      names.size.small,
      names.tone.default,
      className,
    )}
    {...attributes}
  >
    {label}
    {iconRight ? <span class={clsx(styles.icon, names.icon)}>{iconRight}</span> : null}
  </button>
);

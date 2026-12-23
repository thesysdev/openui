import { clsx } from "clsx";
import type { ButtonHTMLAttributes, VNodeChild } from "vue";
import { baseIconButton } from "../../common/react-components";

const { iconButtonStyles: styles, names } = baseIconButton;

export interface BaseIconButtonProps {
  icon: VNodeChild;
  variant: keyof typeof styles.variant;
  className?: string;
}

/** OpenUI's round, small icon button, as the library uses it everywhere. */
export const roundIconButton = (
  { icon, variant, className }: BaseIconButtonProps,
  attributes: ButtonHTMLAttributes,
) => (
  <button
    class={clsx(
      styles.root,
      styles.variant[variant],
      styles.size.small,
      styles.shape.circle,
      styles.tone.default,
      names.root,
      names.variant[variant],
      names.size.small,
      names.shape.circle,
      names.tone.default,
      className,
    )}
    {...attributes}
  >
    <span class={clsx(styles.icon, names.icon)}>{icon}</span>
  </button>
);

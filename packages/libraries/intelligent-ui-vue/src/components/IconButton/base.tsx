import { clsx } from "clsx";
import type { ButtonHTMLAttributes, VNodeChild } from "vue";
import { baseIconButton } from "../../common/react-components";

const { iconButtonStyles: styles, names } = baseIconButton;

export interface BaseIconButtonProps {
  icon: VNodeChild;
  variant: keyof typeof styles.variant;
  className?: string;
  size?: keyof typeof styles.size;
  shape?: keyof typeof styles.shape;
}

/** OpenUI's icon button. Small and round, as the library uses it, unless told otherwise. */
export const roundIconButton = (
  { icon, variant, className, size = "small", shape = "circle" }: BaseIconButtonProps,
  attributes: ButtonHTMLAttributes,
) => (
  <button
    class={clsx(
      styles.root,
      styles.variant[variant],
      styles.size[size],
      styles.shape[shape],
      styles.tone.default,
      names.root,
      names.variant[variant],
      names.size[size],
      names.shape[shape],
      names.tone.default,
      className,
    )}
    {...attributes}
  >
    <span class={clsx(styles.icon, names.icon)}>{icon}</span>
  </button>
);

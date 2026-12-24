import { clsx } from "clsx";
import type { ButtonHTMLAttributes } from "vue";
import { iconButtonStyles, names } from "../../common/components/IconButton/iconButton.styles";
import { glyph } from "../Icon/Glyph";
import { roundIconButton } from "./base";

const VARIANT = { outline: "secondary", ghost: "tertiary", solid: "primary" } as const;

export interface IconButtonProps {
  /** A lucide icon name. */
  icon: string;
  variant?: keyof typeof VARIANT | null;
}

/**
 * Round, icon-only. outline, ghost and solid are OpenUI's secondary, tertiary and primary; primary
 * is the blue accent there, so solid here stays ink.
 */
export function iconButton({ icon, ...props }: IconButtonProps, attributes: ButtonHTMLAttributes) {
  const variant = props.variant ?? "outline";
  return roundIconButton(
    {
      icon: glyph(icon, 16),
      // Half a word while it streams in, such as "gho", has OpenUI's default look.
      variant: VARIANT[variant] ?? "primary",
      className: clsx(
        iconButtonStyles.root,
        names.root,
        variant !== "outline" && iconButtonStyles.variant[variant],
        names.variant[variant],
      ),
    },
    { type: "button", ...attributes },
  );
}

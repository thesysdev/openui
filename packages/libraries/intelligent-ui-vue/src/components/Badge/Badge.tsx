import { clsx } from "clsx";
import { badgeStyles, names } from "../../common/components/Badge/badge.styles";
import { baseTag } from "../../common/react-components";
import { glyph } from "../Icon/Glyph";

export interface BadgeProps {
  text: string;
  color?: "neutral" | keyof typeof names.color | null;
  /** A lucide icon name, shown before the text. */
  icon?: string | null;
}

/** A pill: OpenUI's Tag, with the library's shape and tones. */
export function badge({ text, color, icon }: BadgeProps) {
  const { names: tagNames, tagStyles } = baseTag;
  return (
    <div
      class={clsx(
        tagStyles.root,
        tagNames.root,
        tagStyles.size.sm,
        tagNames.size.sm,
        tagStyles.variant.neutral,
        tagNames.variant.neutral,
        badgeStyles.root,
        names.root,
        color && color !== "neutral" && [badgeStyles.color[color], names.color[color]],
      )}
    >
      {icon ? (
        <span class={clsx(tagStyles.icon, tagNames.icon)}>
          {glyph(icon, 14, clsx(badgeStyles.icon, names.icon))}
        </span>
      ) : null}
      <span class={clsx(tagStyles.text, tagNames.text)}>{text}</span>
    </div>
  );
}

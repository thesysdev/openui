import { clsx } from "clsx";
import { plainText, type Inline } from "../../common/components/Markdown/parse";
import { names, titleStyles } from "../../common/components/Title/title.styles";
import { autoDir } from "../../common/shared/dir";
import { fgText, type Color } from "../../common/shared/props";
import { style } from "../../vue/style";
import { drawInline } from "../Markdown/inline";

export interface TitleProps {
  text: Inline[];
  /** md for a card title, lg for a section, 2xl for a big number. */
  size?: "sm" | "md" | "lg" | "xl" | "2xl" | "3xl";
  color?: Color;
}

// A Map, because a program can ask an object for "constructor".
const HEADING_LEVEL = new Map(Object.entries({ "3xl": 1, "2xl": 2, xl: 2, lg: 2, md: 3, sm: 4 }));

/** A heading; its level follows its size. */
export function title({ text, color, ...props }: TitleProps) {
  const size = props.size ?? "md";
  return (
    <div
      dir={autoDir(plainText(text))}
      role="heading"
      aria-level={HEADING_LEVEL.get(size) ?? 3}
      class={clsx(titleStyles.root, names.root, titleStyles.size[size], names.size[size])}
      style={style({ color: fgText(color) })}
    >
      {drawInline(text)}
    </div>
  );
}

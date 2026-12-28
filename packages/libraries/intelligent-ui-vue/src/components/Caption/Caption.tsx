import { clsx } from "clsx";
import { captionStyles, names } from "../../common/components/Caption/caption.styles";
import { plainText, type Inline } from "../../common/components/Markdown/parse";
import { autoDir } from "../../common/shared/dir";
import { fgText, type Color } from "../../common/shared/props";
import { style } from "../../vue/style";
import { drawInline } from "../Markdown/inline";

/** Small secondary text. */
export const caption = ({ text, color }: { text: Inline[]; color?: Color }) => (
  <p
    dir={autoDir(plainText(text))}
    class={clsx(captionStyles.root, names.root)}
    style={style({ color: fgText(color) })}
  >
    {drawInline(text)}
  </p>
);

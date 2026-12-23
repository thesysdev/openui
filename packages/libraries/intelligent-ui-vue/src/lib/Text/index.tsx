import { Fragment, h } from "vue";
import { inline, plainText } from "../../common/components/Markdown/parse";
import { definitions } from "../../common/lib/definitions";
import { isElement } from "../../common/lib/schemas";
import { autoDir } from "../../common/shared/dir";
import { str } from "../../common/shared/text";
import { drawInline } from "../../components/Markdown/inline";
import { textInline, Text as TextView } from "../../components/Text/Text";
import { bind } from "../bind";

export const Text = bind(definitions.Text, (p) => () => {
  const { text, size, color, weight, italic, lineThrough, tabularNums, maxLines } = p.props;
  // A list mixes words and components. Its direction comes from the words.
  const list = Array.isArray(text);
  const parts = (list ? (text as unknown[]).flat() : [text]).map((part, i) =>
    list && isElement(part) ? part : inline(str(part), list ? `t${i}` : undefined),
  );
  const words = parts.map((part) => (Array.isArray(part) ? plainText(part) : "")).join("");
  return (
    <TextView
      dir={autoDir(words)}
      size={size}
      color={color}
      weight={weight}
      italic={italic}
      lineThrough={lineThrough}
      tabularNums={tabularNums}
      maxLines={maxLines}
      block={parts.some((part) => !Array.isArray(part))}
    >
      {() =>
        parts.map((part, i) =>
          Array.isArray(part)
            ? h(Fragment, { key: i }, drawInline(part))
            : textInline(p.renderNode(part), i),
        )
      }
    </TextView>
  );
});

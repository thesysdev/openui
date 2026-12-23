import { clsx } from "clsx";
import type { VNodeChild } from "vue";
import { names as linkNames, linkStyles } from "../../common/components/Link/link.styles";
import { markdownStyles, names } from "../../common/components/Markdown/markdown.styles";
import { inline, type Inline } from "../../common/components/Markdown/parse";
import { MathBlock } from "../Math/Math";

const draw = (part: Inline): VNodeChild => {
  if (typeof part === "string") return part;
  switch (part.kind) {
    case "code":
      return <code class={clsx(markdownStyles.code, names.code)}>{part.text}</code>;
    case "math":
      return <MathBlock key={part.key} inline tex={part.tex} />;
    case "strong":
      return (
        <strong class={clsx(markdownStyles.strong, names.strong)}>{part.children.map(draw)}</strong>
      );
    case "em":
      return <em>{part.children.map(draw)}</em>;
    case "strike":
      return <s>{part.children.map(draw)}</s>;
    case "link":
      return part.href ? (
        <a
          class={clsx(linkStyles.root, linkNames.root)}
          href={part.href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {part.children.map(draw)}
        </a>
      ) : (
        part.children.map(draw)
      );
  }
};

/** A parsed line as elements. Nothing in the text is read as HTML. */
export const drawInline = (parts: Inline[]): VNodeChild[] => parts.map(draw);

/** A line of text with **bold**, *italic*, `code`, formulas and links. */
export const inlineText = (text: string, key?: string) => drawInline(inline(text, key));

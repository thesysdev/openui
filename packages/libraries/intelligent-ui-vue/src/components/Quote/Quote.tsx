import { clsx } from "clsx";
import { plainText, type Inline } from "../../common/components/Markdown/parse";
import { names, quoteStyles } from "../../common/components/Quote/quote.styles";
import { autoDir } from "../../common/shared/dir";
import { drawInline } from "../Markdown/inline";

/** A quotation or a callout with a side rule; `cite` is the source, shown under it. */
export const quote = ({ text, cite }: { text: Inline[]; cite?: Inline[] }) => (
  <blockquote dir={autoDir(plainText(text))} class={clsx(quoteStyles.root, names.root)}>
    <p class={clsx(quoteStyles.text, names.text)}>{drawInline(text)}</p>
    {cite ? <cite class={clsx(quoteStyles.cite, names.cite)}>{drawInline(cite)}</cite> : null}
  </blockquote>
);

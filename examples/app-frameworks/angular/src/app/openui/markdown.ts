import DOMPurify from "dompurify";
import { marked } from "marked";

/** Model-written markdown as sanitized HTML. */
export function markdown(text: string, inline = false): string {
  const html = inline
    ? marked.parseInline(text, { async: false })
    : marked.parse(text, { async: false });
  return DOMPurify.sanitize(html);
}

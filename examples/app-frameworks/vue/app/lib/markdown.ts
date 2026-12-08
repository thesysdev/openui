import DOMPurify from "dompurify";
import { marked } from "marked";

// Model output is untrusted: sanitize the HTML before it reaches the DOM.
export function renderMarkdown(text: string): string {
  return DOMPurify.sanitize(marked.parse(text, { async: false, gfm: true, breaks: true }));
}

export function renderInlineMarkdown(text: string): string {
  return DOMPurify.sanitize(marked.parseInline(text, { async: false, gfm: true }));
}

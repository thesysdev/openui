---
"@openuidev/react-ui": patch
"@openuidev/react-components": patch
---

Inline `[n]` citations in `TextContent` and `InlineMarkdownRenderer` no longer delete the text when no source backs the number. A marker run is drawn as a citation only when every number in it resolves to a source; otherwise it stays as written, together with the space after it.

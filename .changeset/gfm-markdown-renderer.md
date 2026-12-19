---
"@openuidev/react-ui": patch
---

`MarkDownRenderer` now parses GFM by default, so pipe tables, `~~strikethrough~~` and bare URLs render instead of showing as raw text. It uses the same configuration as `TextContentWrapper` (`singleTilde: false`, so a lone `~` stays literal). Callers that pass their own `remarkPlugins` keep them unchanged.

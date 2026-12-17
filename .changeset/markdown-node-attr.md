---
"@openuidev/react-components": patch
---

`MarkDownRenderer` no longer puts `node="[object Object]"` on every markdown link and inline code element: the hast node react-markdown passes is dropped before the props spread.

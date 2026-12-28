---
"@openuidev/lang-core": patch
---

`mergeStatements` reads the existing program the way `parse()` does. An apostrophe in the text before its code fence, as in `Here's the UI:`, no longer drops the whole program.

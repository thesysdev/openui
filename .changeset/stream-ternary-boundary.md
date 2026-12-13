---
"@openuidev/lang-core": patch
---

The streaming parser continues a multi-line ternary when characters the lexer drops (a no-break space, a zero-width space) come before the `?` or `:`, as `parse()` and `mergeStatements()` do.

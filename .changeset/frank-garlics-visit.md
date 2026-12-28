---
"@openuidev/lang-core": patch
---

Count each statement ID once in streamed results, even when a later definition replaces an earlier one. This makes `meta.statementCount` match the batch parser without changing the rendered value.

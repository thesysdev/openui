---
"@openuidev/lang-core": patch
"@openuidev/intelligent-ui-library": patch
---

A missing closing bracket no longer swallows the next statement.

- `lang-core`: a statement that starts inside an unclosed bracket ends the statement before it.
- `intelligent-ui-library`: needs `@openuidev/lang-core` 1.3.2 or later for this recovery.

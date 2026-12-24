---
"@openuidev/lang-core": patch
---

When a stream ends inside a statement that redefines an earlier name, the redefinition now wins, as it does in `parse()`.

---
"@openuidev/lang-core": patch
---

Preserve object keys when serializing props, state declarations, and AST objects with `jsonToOpenUI`. Quote keys that are not identifiers or would be parsed as literals or state variables, preventing data loss when the output is parsed again.

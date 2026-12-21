---
"@openuidev/lang-core": patch
---

`mergeStatements` keeps statements that only a `$state` default references. They were removed as unreachable, which left the default unresolved.

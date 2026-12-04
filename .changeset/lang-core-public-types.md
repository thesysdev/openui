---
"@openuidev/lang-core": patch
---

A `$defs` entry in `LibrarySpec` / `LibraryJSONSchema` may use any JSON Schema keyword (`oneOf`, `enum`, `allOf`, `id`), so a generated `spec.json` with such a named type imports as `LibrarySpec` without a cast.

---
"@openuidev/lang-core": patch
"@openuidev/channels": patch
---

A field can bind to one item of a `$variable`.

- `lang-core`: item bindings (`$x[i]`, `$x.field`) read and write that item and keep the rest. A loop variable stays in scope in a named `@Each` template.
- `channels`: a field bound to one item of a `$variable` no longer replaces the whole variable.

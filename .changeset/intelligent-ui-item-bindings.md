---
"@openuidev/lang-core": patch
"@openuidev/react-lang": patch
"@openuidev/channels": patch
"@openuidev/intelligent-ui-library": patch
---

A field can bind to one item of a `$variable`.

- `lang-core`, `react-lang`: item bindings (`$x[i]`, `$x.field`) read and write that item and keep the rest. A loop variable stays in scope in a named `@Each` template. A `$variable` declared as an object with only a `value` key (`$item = {value: 5}`) keeps its object.
- `channels`: a field bound to one item of a `$variable` no longer replaces the whole variable.
- `intelligent-ui-library`: needs `@openuidev/lang-core` and `@openuidev/react-lang` 1.3.2 or later for item bindings.

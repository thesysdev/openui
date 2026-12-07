---
"@openuidev/lang-core": patch
---

Renderer runtime: passing a new `initialState` to a mounted renderer no longer fires `onStateUpdate`. It used to fire once with a mixed snapshot: the new form values next to the old `$` bindings.

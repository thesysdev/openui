---
"@openuidev/lang-core": patch
"@openuidev/react-lang": patch
---

A button inside a form no longer sends other forms' values when its own form has no value yet; it still sends the page's `$variables`.

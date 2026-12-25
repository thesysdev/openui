---
"@openuidev/lang-core": patch
---

A nested `@Each` with the same variable name as the loop around it now shadows it, as section 3.5 of the spec says. The outer element used to be put into the inner template too, also when the inner loop came from a statement read inside the outer one.

---
"@openuidev/lang-core": patch
---

`@Each` now reads its list argument outside the loop, so the loop variable can share the name of the statement that holds the list.

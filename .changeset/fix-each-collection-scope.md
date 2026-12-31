---
"@openuidev/lang-core": patch
---

Fix `@Each` materialization so the collection expression (argument 0) is resolved in the outer scope instead of being shadowed when the loop variable has the same name as the statement holding the list.

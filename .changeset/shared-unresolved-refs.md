---
"@openuidev/lang-core": patch
---

Fix exponential parse time and memory when a statement reaches an unresolved or cyclic reference. Such statements are now expanded once and shared like resolved ones.

---
"@openuidev/lang-core": patch
---

`jsonToOpenUI` quotes a member field that the parser would not read back as the same string. It wrote `user."first-name"` as `user.first-name`, which is a subtraction, and `user."$name"` as `user.$name`, which reads the field `name`. Keys of objects inside expressions follow the same rule.

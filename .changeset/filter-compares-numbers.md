---
"@openuidev/lang-core": patch
"openui-server": patch
---

The system prompt now says that `>`, `<`, `>=` and `<=` in `@Filter` compare as numbers, so a date or other text counts as 0. `@Filter` itself is unchanged.

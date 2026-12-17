---
"@openuidev/lang-core": patch
---

`generateSystemPrompt({ cloud: true })` is deprecated. Send `generateSystemPrompt({ library, promptOptions })`, the same prompt as with any other provider: OpenUI Gateway reads the library from it. `cloud: true` still works and is removed at the next major.

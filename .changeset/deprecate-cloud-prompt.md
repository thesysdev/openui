---
"@openuidev/lang-core": patch
---

`generateSystemPrompt({ cloud: true })` is deprecated. Remove `cloud: true` and pass your `library`: the prompt is then the same as with any other provider, and OpenUI Gateway reads the library from it. `instructions` now works without `cloud: true` too, appended after the prompt. Before, it was dropped. `cloud: true` still works and is removed at the next major.

`generateSystemPrompt({ library: spec })` now uses the prompt options inside a spec that `openui generate --spec` wrote, as `cloud: true` already does. Before, they were dropped unless passed separately as `promptOptions`. Options passed as `promptOptions` override the spec's key by key.

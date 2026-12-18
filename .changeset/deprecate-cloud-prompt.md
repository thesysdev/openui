---
"@openuidev/lang-core": patch
---

`generateSystemPrompt({ cloud: true })` is deprecated. Send `generateSystemPrompt({ library, promptOptions })`, the same prompt as with any other provider: OpenUI Gateway reads the library from it. Append the old `instructions` after that prompt, or move them to `preamble` or `additionalRules`; passing `instructions` without `cloud: true` is now a type error instead of being dropped. `cloud: true` still works and is removed at the next major.

`generateSystemPrompt({ library: spec })` now uses the prompt options inside a spec that `openui generate --spec` wrote, as `cloud: true` already does. Before, they were dropped unless passed separately as `promptOptions`. Options passed as `promptOptions` override the spec's key by key.

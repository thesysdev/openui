---
"@openuidev/lang-core": patch
"openui-server": patch
---

`generateSystemPrompt({ cloud: true })` and Python's `generate_system_prompt` now send a spec's own `promptOptions` (written by `openui generate --spec`) as `systemPromptOptions` instead of inside `chatLibrary`, where OpenUI Cloud rejected it. Passing prompt options in both the spec and the option now throws.

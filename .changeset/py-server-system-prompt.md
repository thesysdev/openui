---
"openui-server": patch
---

`generate_system_prompt(library=...)` now builds the full openui-lang system prompt without requiring `cloud=True`, matching `@openuidev/server`. It reads `promptOptions` from the spec, lets `prompt_options` override them key by key, and appends `instructions` after the prompt. `cloud=True` still works and is deprecated.

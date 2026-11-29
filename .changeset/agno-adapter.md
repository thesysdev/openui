---
"@openuidev/agno": patch
"@openuidev/react-headless": patch
"@openuidev/react-ui": patch
---

Add `@openuidev/agno`: `createAgnoLLM`, `agnoAGUIAdapter`, `agnoStorage`, and `agnoOpenUIPromptRenderer` connect OpenUI chat interfaces to Agno AgentOS (AG-UI streaming, session history, and `prompt_openui` human-in-the-loop calls). `@openuidev/react-headless` adds `processToolResult` and exports `CreateToolResult`; tool renderer controls in `@openuidev/react-ui` now include `toolCallId` and `toolName`.

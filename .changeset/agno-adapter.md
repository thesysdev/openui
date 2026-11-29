---
"@openuidev/agno": patch
"@openuidev/react-headless": patch
"@openuidev/react-ui": patch
---

Add `@openuidev/agno`: `createAgnoLLM`, `agnoAGUIAdapter`, `agnoStorage`, and `agnoOpenUIPromptRenderer` connect OpenUI chat interfaces to Agno AgentOS (AG-UI streaming, session history, and `prompt_openui` human-in-the-loop calls). `@openuidev/react-headless` adds `processToolResult` and exports `CreateToolResult`; `@openuidev/react-ui` tool renderer controls now include `toolCallId` and `toolName`, and `AgentInterface` accepts `getThreadMenuActions` to add link or callback actions to each thread's menu. Fixes the page ignoring pointer input after renaming a chat from the thread menu (`@radix-ui/react-dialog` now `^1.1.23`, sharing the dropdown menu's dismissable layer).

---
"@openuidev/react-ui": patch
---

`AgentInterface` accepts `toolProvider` and `queryLoader` and forwards them to the built-in GenUI assistant message, so a self-hosted app can resolve `Query()` tool calls in generated programs without replacing `AssistantMessage` with a reimplementation of internal message parsing. Previously only the cloud artifact path wired tools up; apps rendering `Query()` nodes through the stock thread view had to fork `GenUIAssistantMessage`. A custom `components.AssistantMessage` still overrides the built-in message and keeps full control.

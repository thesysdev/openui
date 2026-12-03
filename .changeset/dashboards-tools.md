---
"@openuidev/server": patch
---

Dashboards ship their agent tools: `dashboards.tools()` returns `create_dashboard`, `edit_dashboard` and `get_dashboard`, ready for your agent (the AI SDK takes them as is; LangChain, Mastra and OpenAI Agents in one line). `{ stream: true }` makes each `execute` an async generator function that streams create and edit, for the AI SDK and LangChain, and `signal` cancels the calls.

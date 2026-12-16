---
"@openuidev/langchain": minor
---

Migrate `@openuidev/langchain` from LangGraph's deprecated event streaming ("protocol v2") endpoints to `POST /threads/{thread_id}/runs/stream` with `if_not_exists: "create"`, `stream_mode: ["messages-tuple", "updates"]`, `on_disconnect: "cancel"`, and `stream_subgraphs` support (default `true`). Map `metadata`, `messages` / `messages|<namespace>`, `response_metadata.output` `function_call_output` items, `updates` `__interrupt__`, and `error` events directly to AG-UI SSE without requiring agent-side `openUIStreamTransformer`, and mark `@openuidev/langchain/transformer` `@deprecated`.

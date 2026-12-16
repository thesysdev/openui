# `@openuidev/langchain`

LangChain and LangGraph integration primitives for streaming OpenUI generative interfaces over AG-UI.

The package connects two pieces:

1. A Web-standard server helper starts a LangGraph run on `POST /threads/{thread_id}/runs/stream` (`messages-tuple` and `updates` stream modes) and translates text deltas, tool calls, tool results, provider-run tool outputs, subgraph streams, interrupts, and run lifecycle events directly into AG-UI Server-Sent Events.
2. OpenUI's `agUIAdapter()` consumes the response without LangChain-specific frontend code.

The APIs use Web-standard `Request`, `Response`, `fetch`, and `ReadableStream`. They do not depend on Next.js, DeepAgents, or agent-side stream transformers.

## Install

```bash
npm install @openuidev/langchain
```

The server helpers communicate with LangGraph Server over HTTP and do not load `@langchain/langgraph` at runtime.

## Add a server route

`createLangChainStreamResponse` accepts any Web-standard `Request`, so it can be returned directly from Next.js and other compatible route handlers:

```ts
import { createLangChainStreamResponse } from "@openuidev/langchain";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return createLangChainStreamResponse(request, {
    apiUrl: process.env.LANGGRAPH_API_URL ?? "http://localhost:2024",
    assistantId: process.env.LANGGRAPH_ASSISTANT_ID ?? "agent",
    apiKey: process.env.LANGSMITH_API_KEY,
    debug: process.env.NODE_ENV !== "production",
  });
}
```

Use `prepareInput` when the graph needs additional fields from the browser request, such as a provider-managed conversation id or model selection:

```ts
return createLangChainStreamResponse(request, {
  apiUrl: process.env.LANGGRAPH_API_URL ?? "http://localhost:2024",
  assistantId: "agent",
  prepareInput: ({ messages, requestBody }) => ({
    messages: messages.slice(-1),
    conversationId: requestBody.threadId,
    model: requestBody.model,
  }),
});
```

The route expects a non-empty `{ messages: Message[] }` body in AG-UI format and returns a JSON `400` response for malformed input. It converts text and multimodal user content to LangChain messages. Complete assistant tool-call and tool-result pairs are preserved; only incomplete calls and orphaned results are removed before starting the run.

The relay sends `if_not_exists: "create"`, `stream_mode: ["messages-tuple", "updates"]`, `stream_subgraphs: true` (pass `streamSubgraphs: false` to omit nested subgraph streams), and `on_disconnect: "cancel"`.

Each call uses a temporary LangGraph thread and makes a bounded cleanup attempt before closing a normally completed response. Pass `cleanupThread: false` when the thread must remain available for local debugging. On serverless platforms, pass the platform's `waitUntil`-style registration function through the `waitUntil` option so cleanup can survive a client disconnect. Upstream response bodies and registered graph ids are redacted from stream errors by default; pass `debug: true` only in a trusted development environment to include them.

## Connect OpenUI

The route returns AG-UI SSE with `RUN_STARTED` and `RUN_FINISHED`/`RUN_ERROR` lifecycle events, so the browser only needs OpenUI's AG-UI adapter:

```tsx
import { AgentInterface, agUIAdapter, fetchLLM } from "@openuidev/react-ui";

const llm = fetchLLM({
  url: "/api/chat",
  streamAdapter: agUIAdapter(),
});

export function Chat() {
  return <AgentInterface llm={llm} />;
}
```

## Lower-level streaming

Use `streamOpenUI` when a route needs to build the LangGraph input itself:

```ts
import { streamOpenUI } from "@openuidev/langchain";

const body = streamOpenUI({
  apiUrl: "http://localhost:2024",
  assistantId: "agent",
  input: { messages: [{ type: "human", content: "Hello" }] },
  signal: request.signal,
});

return new Response(body, {
  headers: { "Content-Type": "text/event-stream" },
});
```

Cancelling the returned stream or aborting the supplied signal cancels the upstream LangGraph run.

## Migrating from `@openuidev/langchain/transformer`

No agent-side `streamTransformers` configuration is needed anymore—remove `openUIStreamTransformer` from `createDeepAgent(...)` or your graph options. `@openuidev/langchain/transformer` remains exported and marked `@deprecated` for backwards compatibility while LangGraph retires event streaming ("protocol v2").

## API

- `createLangChainStreamResponse(request, options)` — complete AG-UI request to LangGraph `runs/stream` response helper for chat routes.
- `streamOpenUI(options)` — lower-level LangGraph `runs/stream` runner and AG-UI SSE relay.
- `CreateLangChainStreamResponseOptions`, `PrepareLangChainRunInputContext`, `StreamOpenUIOptions`, and `LangChainInputMessage` — exported TypeScript types.
- `openUIStreamTransformer()` from `@openuidev/langchain/transformer` — deprecated protocol-v2 stream-transformer export retained for backwards compatibility.

See the repository's [`examples/agent-frameworks/langgraph-platform`](https://github.com/thesysdev/openui/tree/main/examples/agent-frameworks/langgraph-platform) for a complete local and LangGraph Platform example.

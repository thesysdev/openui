# OpenUI + DeepAgents Chat

A generative-UI chat app where the responses are produced by a
[deepagents](https://www.npmjs.com/package/deepagents) agent and rendered live
with [OpenUI](https://openui.com).

The agent has mock **weather**, **finance**, and **research** tools.
`@openuidev/langchain` streams LangGraph `runs/stream` (`messages-tuple` and
`updates`) and translates them into AG-UI events, so the browser can use
OpenUI's AG-UI stream adapter.

```
browser ──fetch /api/chat──▶ Next.js route ──runs/stream──▶ LangGraph server
   ▲                              │                         (deepagent + tools)
   └────── SSE (AG-UI) ◀──────────┘
        parsed by agUIAdapter()
```

## How it connects

| Piece             | File                        | Role                                                                                                                                                                   |
| ----------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend          | `src/app/page.tsx`          | `<AgentInterface llm={fetchLLM({ url: "/api/chat", streamAdapter: agUIAdapter() })}>` using the AG-UI stream protocol.                                                 |
| Proxy             | `src/app/api/chat/route.ts` | Uses `createLangChainStreamResponse` to convert AG-UI messages, call LangGraph `runs/stream`, and emit AG-UI SSE. Keeps the API key + deployment URL server-side.      |
| Graph             | `src/agent/agent.ts`        | `createDeepAgent` with the generated OpenUI system prompt and the mock tools.                                                                                          |
| Integration       | `@openuidev/langchain`      | Maps LangGraph `metadata`, `messages`, `updates` (`__interrupt__`), and `error` events into AG-UI events, manages temporary runs/threads, and cleans up on completion. |
| Tools             | `src/agent/tools.ts`        | Mock `get_weather` / `get_stock_price` / `search_web` (no external keys needed).                                                                                       |
| Component library | `src/library.ts`            | Re-exports `library` from `@openuidev/intelligent-ui-library`. `pnpm generate` writes `src/generated/spec.json`.                                                       |

The shared integration package uses Web-standard requests, responses, fetch,
and streams. It does not depend on Next.js or DeepAgents.

The server route uses LangGraph's standard `runs/stream` API (`messages-tuple`
and `updates` stream modes).

## Getting started (local)

This example runs **two processes**: the LangGraph server (runs the model) and
the Next.js app (serves the UI). The default dev script starts both.

Install dependencies from this standalone example directory with `pnpm install --ignore-workspace`.

1. Create a `.env` from the template:

   ```bash
   cp .env.example .env
   ```

   ```env
   THESYS_API_KEY=sk-th-...
   LANGGRAPH_API_URL=http://localhost:2024
   LANGGRAPH_ASSISTANT_ID=agent
   ```

2. Start the LangGraph server and Next.js app together:

   ```bash
   pnpm dev
   ```

   This generates the OpenUI prompt once, starts the LangGraph server on
   `:2024`, and starts Next.js on `:3000`.

   If you prefer separate terminals, run:

   ```bash
   pnpm langgraph:dev
   # in another terminal
   pnpm exec next dev
   ```

Open [http://localhost:3000](http://localhost:3000) and try a starter such as
"Weather in Tokyo" or "AAPL stock price".

> `THESYS_API_KEY` is read by the **LangGraph server** (it runs the LLM), so it
> belongs in `.env` next to `langgraph.json`. The Next.js app only needs the
> `LANGGRAPH_*` variables. The example route enables detailed upstream errors
> outside production so a misconfigured graph id is visible during local setup.

## Using LangGraph Cloud / Platform

Deploy the graph (this folder already has a `langgraph.json`) and point the app
at the deployment instead of localhost — no app code changes:

```env
LANGGRAPH_API_URL=https://your-deployment.us.langgraph.app
LANGGRAPH_ASSISTANT_ID=agent        # graph name, or a created assistant id
LANGSMITH_API_KEY=lsv2-...          # auth for the deployment
```

`LANGSMITH_API_KEY` is sent as `x-api-key` from the server side only.
Restart `pnpm dev` after changing `.env`.

## Customizing

- **Change agent behavior:** update the deepagent prompt or tool list in
  `src/agent/agent.ts`.
- **Use real tools:** replace the mock bodies in `src/agent/tools.ts` with real
  API calls.
- **Change what the model can render:** edit `src/library.ts`, then re-run
  `pnpm generate` (the dev scripts do this for you).

## Component library and theme

Answers use `@openuidev/intelligent-ui-library` (pinned to `0.0.2`), rooted at `Col`. `src/library.ts` re-exports its `library` and extends its `promptOptions` and `additionalRules` with form submission and conditional field rules, preserving the default examples.

`pnpm generate` runs `openui generate src/library.ts --spec --out src/generated/spec.json` before development, builds and verification. `cloudInstructions()` passes the library and prompt options separately to `generateSystemPrompt({ library, promptOptions })`, the same prompt OpenUI OSS uses.

The frontend keeps `AgentInterface`, adapters, theming and styles from `@openuidev/react-ui`. The new library's `ThemeProvider` and the chat's `theme` receive the same `useSystemThemeMode()` value, so answers follow the chat in light and dark mode.

Previously saved answers using old components cannot render with this library. Start a new chat to generate answers with `Col`, `Title`, `Text`, `Chart` and the other current components.

## Learn more

- [OpenUI docs](https://openui.com/docs) and the [Agent Interface adapters guide](https://www.openui.com/docs/agent/reference/adapters-and-formats)
- [DeepAgents](https://www.npmjs.com/package/deepagents) and [LangGraph.js docs](https://langchain-ai.github.io/langgraphjs/)

## Verify

```bash
pnpm verify
```

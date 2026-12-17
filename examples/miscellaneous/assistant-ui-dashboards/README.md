# OpenUI x assistant-ui Dashboards

An [assistant-ui](https://www.assistant-ui.com) chat that builds live dashboards about any npm package or GitHub repository. Each dashboard is a card in the chat that opens full size beside it, in the renderer's own panel. OpenUI Cloud stores it, built from [`@openuidev/dashboard-library`](https://www.npmjs.com/package/@openuidev/dashboard-library), and its numbers load live from npm, GitHub and [OSV.dev](https://osv.dev) every time it opens. Ask for a change and the same dashboard updates in place.

It runs on Next.js and the AI SDK, with the chat on OpenUI Gateway and the dashboards from `@openuidev/server`. Chats stay in the browser's `localStorage`.

## Run

Requirements: Node.js 22.13+ and npm. This example is standalone, outside the package workspace.

```bash
npm install
npm run generate:apiKey
npm run dev
```

`generate:apiKey` writes a `THESYS_API_KEY` to `.env.local`; you can also create one in the [Thesys Console](https://console.thesys.dev/keys). The same key runs the chat and the dashboards. Then open http://localhost:3000.

Both default models are free, so the example runs without [credits](https://www.openui.com/docs/gateway/pricing-credits). Free models have usage limits. To go past them, add credits or your own provider key with [BYOK](https://www.openui.com/docs/gateway/byok), then set both models to a paid [model](https://www.openui.com/cloud/gateway/models).

Optional settings in `.env.local` (see `.env.example`):

- `GITHUB_TOKEN`: raises GitHub's limit from 60 to 5,000 requests an hour. No scopes needed.
- `OPENUI_MODEL`: the chat model. Default `google/gemini-4-neon-free`.
- `OPENUI_DASHBOARD_MODEL`: the model that builds dashboards. Default `google/gemini-4-neon-free` with `reasoningEffort: "low"`.
- `THESYS_BASE_URL`: another OpenUI Cloud deployment, such as a local stack at `http://localhost:3102`. Set it before `npm run dev` or `npm run build`.

Try:

- “Compare weekly npm downloads for react, vue and svelte over the last 6 months.”
- “Security overview for lodash: known vulnerabilities by severity and which versions fix them.”
- With a dashboard open: “add a GitHub stars row for each framework.”

## How it works

```
browser (assistant-ui)               /api/chat (AI SDK)                       OpenUI Cloud
Thread ──messages──────────────────► streamText, dashboards.tools()
                                     model calls create_dashboard ─execute──► dashboards.create()
                                     ◄─ result: a sentence + the dashboard's reference ─┘
card (the tool's render) ◄─────────── streamed with the reply
  opens the panel ─► LiveArtifactRenderer streams the dashboard by its reference
                     Query() ─► /api/interpreter ─► data tools, MCP tools, generated scripts
```

1. `/api/chat` streams the reply with the tools from `dashboards.tools({ userId }, { stream: true, signal: request.signal })`: `create_dashboard`, `edit_dashboard` and `get_dashboard`. Their descriptions tell the model how to use them, so `src/lib/prompt.ts` only adds this app's context. What the data means goes in the dashboard definition's `instructions` instead, since the dashboard model never sees the chat's prompt.
2. `create_dashboard` builds the dashboard on this server. It yields "Started…" as soon as the dashboard has an id, then "Created…" or "Couldn't…" once it's saved or failed, and the model replies after the last one. The build runs inside the chat request, so the route sets `maxDuration = 300`.
3. assistant-ui renders each call with `DashboardCard`, registered in `src/components/app.tsx`: `LiveArtifactRenderer`'s preview card, with the main area as its `renderInHtmlElement`. A new dashboard opens there as soon as the call starts and streams as it's generated. Other tool calls, such as `get_dashboard`, show in the chat's tool-call group.
4. The dashboard loads its data with `Query()` calls, which `/api/interpreter` runs on this server with `dashboards.interpreter.execute()`.
5. For a change, the model calls `edit_dashboard`. The open dashboard stays on screen until the new version is ready.

## Data sources

| Source                                         | Tools                                                                  | Notes                                          |
| ---------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------- |
| npm (`src/lib/data/npm.ts`)                    | `get_npm_downloads`, `get_npm_package`                                 | No key                                         |
| GitHub (`src/lib/data/github.ts`)              | `get_github_repo`, `get_github_commit_activity`, `get_github_releases` | 60 requests an hour, 5,000 with `GITHUB_TOKEN` |
| OSV.dev MCP server (`src/lib/data/osv-mcp.ts`) | `osv.vulnerabilities`, `osv.compare_packages`                          | Passed with `defineDashboard({ mcp })`         |

Each data tool has a description, a JSON Schema, and an example output, so the model knows the data's shape. The tools are read-only, time out after 10 seconds, and cache results for a few minutes. In your app, pass the client of any MCP server your agent already uses as `mcp`.

## Files

| File                                  | Purpose                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------ |
| `src/lib/openui.ts`                   | `OpenUIClient`, the dashboard definition with `instructions`, the user   |
| `src/lib/data/`                       | The npm, GitHub and OSV.dev data tools                                   |
| `src/lib/prompt.ts`                   | The agent's system prompt: this app's context                            |
| `src/library.ts`                      | The dashboard library; `npm run generate` writes its spec for the server |
| `src/app/api/chat/route.ts`           | `streamText` on OpenUI Gateway with `dashboards.tools()`                 |
| `src/app/api/interpreter/route.ts`    | Runs dashboards' `Query()` calls with `dashboards.interpreter`           |
| `src/app/api/frontend-token/route.ts` | The user's frontend token for OpenUI Cloud                               |
| `src/components/app.tsx`              | Runtime, providers, the dashboard tool cards, and the layout             |
| `src/components/threads.tsx`          | Chats, kept in `localStorage`, and which chat made each dashboard        |
| `src/components/dashboard-rail.tsx`   | The left rail: `useArtifactList()` filtered to dashboards                |
| `src/components/dashboard.tsx`        | The chat's card and the rail's dashboards, with `LiveArtifactRenderer`   |
| `src/components/assistant-ui/`        | assistant-ui's `Thread`, trimmed for a text-only chat                    |

## Deploying

Every browser shares one local user (`DEMO_USER_ID`). Before deploying, add [authentication](https://www.openui.com/docs/gateway/authentication) and use the signed-in user's id for the frontend token and the dashboard tools. Add rate limits to the routes, and set `GITHUB_TOKEN`.

OpenUI Cloud stores each dashboard's definition, not its data: numbers reach the browser only through `/api/interpreter`, from your server.

## Verify

```bash
npm run verify
```

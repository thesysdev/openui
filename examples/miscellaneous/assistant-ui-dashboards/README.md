# OpenUI x assistant-ui Dashboards

A text-only [assistant-ui](https://www.assistant-ui.com) chat whose model builds live dashboards about any npm package or GitHub repository. Each dashboard is an artifact: a card in the chat that opens it full size beside the conversation. It's stored in OpenUI Cloud and built from [`@openuidev/dashboard-library`](https://www.npmjs.com/package/@openuidev/dashboard-library), but its numbers load live every time it opens: downloads and releases from npm, stars and commit activity from GitHub, and known vulnerabilities from [OSV.dev](https://osv.dev) through an MCP server. Ask for a change and the same dashboard updates in place.

It runs on Next.js, assistant-ui with the AI SDK on OpenUI Gateway's Chat Completions API, and `@openuidev/server`'s dashboards. The chat is your own agent, with threads kept in the browser's `localStorage`; OpenUI Cloud runs its model and builds, stores, and streams the dashboards.

## Run

Requirements: Node.js 22.13+ and npm. This is a standalone example outside the package workspace.

```bash
npm install
```

Mint a `THESYS_API_KEY` into `.env.local`, or create one in the [Thesys Console](https://console.thesys.dev/keys) and add it there yourself. The same key runs the chat and the dashboards:

```bash
npm run generate:apiKey
```

Both default models are free, so the example runs without [credits](https://www.openui.com/docs/gateway/pricing-credits). Free models have usage limits. To go past them, add credits or your own provider key with [BYOK](https://www.openui.com/docs/gateway/byok), then set `OPENUI_MODEL` and `OPENUI_DASHBOARD_MODEL` to a paid [model](https://www.openui.com/cloud/gateway/models).

Optional settings, also in `.env.local` (see `.env.example`):

- `GITHUB_TOKEN` raises GitHub's rate limit from 60 to 5,000 requests an hour. Any token works; public repositories need no scopes. Without it, a few GitHub dashboards an hour are fine.
- `OPENUI_MODEL` selects the chat model, as a Gateway `provider/model` identifier; the default is `google/gemini-4-neon-free`.
- `OPENUI_DASHBOARD_MODEL` selects the model that builds dashboards; the default, and the recommended model, is `google/gemini-4-neon-free`.
- `THESYS_BASE_URL` points the app at another OpenUI Cloud deployment, such as a local stack at `http://localhost:3102`; the default is `https://api.thesys.dev`. The browser then reaches it through this app's origin, so set it before `npm run dev` or `npm run build`.

```bash
npm run dev
```

Open http://localhost:3000. To use another port, run `npm run dev -- --port 3001`.

Try:

- “Compare weekly npm downloads for react, vue and svelte over the last 6 months.”
- “A health dashboard for vercel/next.js: stars, open issues, release cadence and npm downloads.”
- “Security overview for lodash: known vulnerabilities by severity and which versions fix them.”
- With a dashboard open: “add a GitHub stars row for each framework.”
- Reload the page: your chats are under **Chats**, and your dashboards, with pin, unpin and delete, under **Dashboards**.

## Data sources

Dashboards load their data from three kinds of source, all public and free:

| Source                                         | Tools                                                                  | Notes                                                                                           |
| ---------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| npm (`src/lib/data/npm.ts`)                    | `get_npm_downloads`, `get_npm_package`                                 | No key. Downloads per day, week, or month for up to five packages; metadata and release history |
| GitHub (`src/lib/data/github.ts`)              | `get_github_repo`, `get_github_commit_activity`, `get_github_releases` | 60 requests an hour without `GITHUB_TOKEN`, 5,000 with it                                       |
| OSV.dev MCP server (`src/lib/data/osv-mcp.ts`) | `osv.vulnerabilities`, `osv.compare_packages`                          | An MCP server running in this process, offered with `defineDashboard({ mcp })`                  |

Each data tool has a description, a JSON Schema for its arguments, and a static example output, so the model knows the data's shape. While it builds a dashboard, it also calls the tools to see their real output, so they are read-only and return small results. Calls time out after 10 seconds or when the dashboard's request ends, results are cached for a few minutes to stay inside the rate limits, and arguments are read leniently: a filter nobody has picked yet arrives as `""` or `null`, and limits are clamped.

The OSV tools come from a real MCP server (`McpServer` from `@modelcontextprotocol/sdk`) connected over MCP's in-memory transport. In your app, pass the client of any MCP server your agent already uses; `defineDashboard` offers its read-only tools to dashboards, with `outputs` as their example results.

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

1. The chat sends the thread to `/api/chat`, which streams a reply from OpenUI Gateway with the tools from `dashboards.tools()`: `create_dashboard`, `edit_dashboard`, and `get_dashboard`. Their descriptions tell the model how to use them and what data dashboards can show, so `src/lib/prompt.ts` only adds this app's own instructions.
2. The model calls `create_dashboard` with a title and a description of the dashboard. The route asks for the tools with `{ stream: true, signal: request.signal }`, so the tool runs on this server and calls `dashboards.create()` with `{ stream: true }`: the dashboard shows while it's being built, and the build stops if the chat request ends. The tool streams two results: "Started…" as soon as the dashboard has an id, and "Created…" or "Couldn't…" once it's saved or failed. Each, written by OpenUI Cloud, is a sentence for the model plus the dashboard's reference. The model reads the last one and replies in a sentence or two. The build runs inside the chat request until the dashboard is saved, so `/api/chat` sets `maxDuration = 300` to give it time to finish.
3. assistant-ui renders the tool call with the card `src/components/app.tsx` registers for it. When the first result arrives, the card opens the dashboard beside the chat. `LiveArtifactRenderer` says what the build is doing by name, such as "Calling get_npm_downloads…", then streams the dashboard from OpenUI Cloud as it's generated.
4. The dashboard loads its data with `Query()` calls. The renderer sends each one to `/api/interpreter`, where `dashboards.interpreter.execute()` runs the matching data tool or MCP tool on this server, or a script the dashboard was generated with, which calls the same tools.
5. For a change, the model calls `edit_dashboard` with the id from the first tool result. The open dashboard stays on screen until the new version is ready, then every renderer showing it switches over.

## Chats and dashboards

The sidebar has two tabs:

- **Chats** is assistant-ui's thread list, kept in this browser. `src/components/threads.tsx` is a `RemoteThreadListAdapter` with a history adapter over `localStorage`: it creates, lists, titles and deletes threads, and saves each message in assistant-ui's own format, tool calls included, so a thread reloads with its dashboard cards. Swap its storage helpers for your database to keep threads on your server; OpenUI Cloud never sees them.
- **Dashboards** lists the user's dashboards with `useArtifactList()` from `@openuidev/react-ui/cloud`: pinned ones first, then the rest, newest first, each with pin, unpin, and delete. Every list and renderer shares one cache, so a change shows everywhere at once. A row opens its dashboard by id; a new dashboard joins the list once it finishes generating and OpenUI Cloud saves it.

## The tool cards

The dashboard tools run on the server, so OpenUI Cloud and `THESYS_API_KEY` stay there; the browser only renders their calls. `src/components/app.tsx` registers `DashboardCard` for `create_dashboard` and `edit_dashboard` as backend tools with `Tools({ toolkit })`. Both render standalone, so their card sits in the message rather than in the tool-call group.

The chat is assistant-ui's `Thread` and `ThreadList` from its shadcn registry, in `src/components/assistant-ui/`, trimmed for a text-only chat: no attachments, files, images, or thread search.

## The component library

`src/library.ts` exports `library` from `@openuidev/dashboard-library`: 46 dashboard components, from the `Dashboard` root, sections, card rows and filters to metrics, charts and tables. `npm run generate` writes its specification to `src/generated/spec.json`, which the server builds dashboards from, so it never loads React components; the browser renders dashboards with the library itself. `src/lib/openui.ts` passes the library's examples and rules to the model that builds them, with this app's own preamble.

## The server

`src/lib/openui.ts` defines every dashboard once with `openui.defineDashboard({ library, model, tools, mcp, promptOptions })`. `/api/frontend-token` returns `openui.createFrontendToken({ userId })`, a short-lived token that reads only that user's dashboards. The dashboard tools pass the same `userId`, so the dashboards they create belong to that user. There's no sign-in, so every browser shares one local user (`DEMO_USER_ID`, default `assistant-ui-dashboards-demo`).

## Files

| File                                  | Purpose                                                               |
| ------------------------------------- | --------------------------------------------------------------------- |
| `src/lib/data/`                       | npm, GitHub, and OSV.dev data tools, with timeouts and caching        |
| `src/lib/openui.ts`                   | `OpenUIClient`, the dashboard definition, the base URL and local user |
| `src/lib/prompt.ts`                   | This app's chat instructions                                          |
| `src/library.ts`                      | The kit's library, for `npm run generate`                             |
| `src/app/api/chat/route.ts`           | `streamText` on OpenUI Gateway with `dashboards.tools()`              |
| `src/app/api/interpreter/route.ts`    | Runs dashboards' `Query()` calls with `dashboards.interpreter`        |
| `src/app/api/frontend-token/route.ts` | The user's frontend token for OpenUI Cloud                            |
| `src/components/app.tsx`              | Runtime, providers, the dashboard tool cards, and the layout          |
| `src/components/threads.tsx`          | assistant-ui's thread list, kept in `localStorage`                    |
| `src/components/dashboard-list.tsx`   | The Dashboards tab: `useArtifactList()` with pin, unpin, and delete   |
| `src/components/assistant-ui/`        | assistant-ui's `Thread` and `ThreadList`, from its registry           |
| `src/components/dashboard.tsx`        | The dashboard card and the panel with `LiveArtifactRenderer`          |

`npm run generate` creates the ignored component specification before dev/build/verify.

## Deploying

The app binds to loopback and every browser shares one local user. For deployment, add [authentication](https://www.openui.com/docs/gateway/authentication) and use the signed-in user's id for the frontend token and the dashboard tools. Pass the user as the interpreter's `context` if data tools should return only what they may see. Add request-size and rate limits to the routes, and set `GITHUB_TOKEN`.

OpenUI Cloud stores each dashboard's definition, not its data: numbers reach the browser only through `/api/interpreter`, from your server. OpenUI Gateway receives the conversation to run the chat model; dashboard generation receives only each dashboard's title and description, and the data tools' descriptions and example outputs.

## Verify

```bash
npm run verify
```

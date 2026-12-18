# OpenUI x assistant-ui Dashboards

An [assistant-ui](https://www.assistant-ui.com) chat that builds live dashboards about how countries compare and how markets move. Each dashboard is a card in the chat that opens full size beside it, in the renderer's own panel. OpenUI Cloud stores it, built from [`@openuidev/dashboard-library`](https://www.npmjs.com/package/@openuidev/dashboard-library), and its numbers load from [Our World in Data](https://ourworldindata.org) and [biquote](https://biquote.io)'s market prices every time it opens. Ask for a change and the same dashboard updates in place.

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

- `OPENUI_MODEL`: the chat model. Default `google/gemini-4-neon-free`.
- `OPENUI_DASHBOARD_MODEL`: the model that builds dashboards. Default `google/gemini-4-neon-free` with `reasoningEffort: "low"`.
- `THESYS_BASE_URL`: another OpenUI Cloud deployment, such as a local stack at `http://localhost:3102`. Set it before `npm run dev` or `npm run build`.

Try:

- “GDP per person in the G7 since 1990.”
- “Did the lira, peso and real fall faster than prices rose at home?” joins the two sources: the dashboard's script compares a year of currency candles with each country's inflation.
- With a dashboard open: “add life expectancy for the same countries.”

## How it works

```
browser (assistant-ui)               /api/chat (AI SDK)                       OpenUI Cloud
Thread ──messages──────────────────► streamText, data tools + dashboards.tools()
                                     model calls create_dashboard ─execute──► dashboards.create()
                                     ◄─ result: a sentence + the dashboard's reference ─┘
card (the tool's render) ◄─────────── streamed with the reply
  opens the panel ─► LiveArtifactRenderer streams the dashboard by its reference
                     Query() ─► /api/interpreter ─► owid_data, market_*, scripts
```

1. `/api/chat` streams the reply with the tools from `dashboards.tools({ userId }, { stream: true, signal: request.signal })`: `create_dashboard`, `edit_dashboard` and `get_dashboard`, next to the data tools. Their descriptions tell the model how to use them, so `src/lib/prompt.ts` only adds this app's context. What the data means goes in the dashboard definition's `instructions` instead, since the dashboard model never sees the chat's prompt.
2. `create_dashboard` builds the dashboard on this server. It yields "Started…" as soon as the dashboard has an id, then "Created…" or "Couldn't…" once it's saved or failed, and the model replies after the last one. The build runs inside the chat request, so the route sets `maxDuration = 300`.
3. assistant-ui renders each call with `DashboardCard`, registered in `src/components/app.tsx`: `LiveArtifactRenderer`'s preview card, with the main area as its `renderInHtmlElement`. A new dashboard opens there as soon as the call starts and streams as it's generated. Other tool calls, such as `market_quotes`, show in the chat's tool-call group.
4. The dashboard loads its data with `Query()` calls, which `/api/interpreter` runs on this server with `dashboards.interpreter.execute()`.
5. The left rail lists dashboards, not chats. Picking one opens it with the chat it was made in, or an empty one. The composer shows it as selected, and each message sends its id and name to `/api/chat`, which adds them to the system prompt, so “add population” needs no more than that.
6. For a change, the model calls `edit_dashboard`. The open dashboard stays on screen until the new version is ready.

## Data

Four tools in `src/lib/data/`, on two public sources that need no key. Each one returns rows, with numbers as numbers and times as ISO strings.

Both models get them. The dashboard model writes its queries from their descriptions, without calling them first (`toolChoice: "none"`), and the dashboard calls them every time it opens. The chat model uses them for quick questions, such as today's gold price, and to check what the data covers; `src/lib/chat-tools.ts` caps each of its results at 200 rows, since the chat resends them with every message.

**Countries: [Our World in Data](https://ourworldindata.org)** (`owid.ts`).

- `owid_data` loads one of 19 listed charts, such as `life-expectancy` or `inflation-of-consumer-prices`, for some countries or all of them and a range of years. It returns `{ title, unit, rows: [{ country, name, year, value }], truncated }`, with at most 5,000 rows. Without `countries`, rows skip regions and groups such as "World", so a ranking holds only countries; name `OWID_WRL` for the World.
- A chart's whole CSV loads once, stays cached for 6 hours, and is filtered on the server.

**Markets: [biquote](https://biquote.io)** (`markets.ts`), with about 40 listed symbols for currencies, crypto, metals, oil, indices and US stocks.

- `market_quotes` gives the latest prices, and says when a market is closed. `market_candles` gives one symbol's candles, daily ones back 500 days. `market_movers` gives today's gainers, losers or most active.
- Prices are a broker feed's mid price, not official closes, and responses are cached for a minute.

Each request times out after 10 seconds; the interpreter route allows 15.

## Files

| File                                  | Purpose                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------ |
| `src/lib/openui.ts`                   | `OpenUIClient`, the dashboard definition with `instructions`, the user   |
| `src/lib/data/owid.ts`                | The Our World in Data tools                                              |
| `src/lib/data/markets.ts`             | The market price tools                                                   |
| `src/lib/chat-tools.ts`               | The data tools for the chat, with their rows capped                      |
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

Every browser shares one local user (`DEMO_USER_ID`). Before deploying, add [authentication](https://www.openui.com/docs/gateway/authentication) and use the signed-in user's id for the frontend token and the dashboard tools. Add rate limits to the routes. Both sources are free public services: cache on your side rather than loading them for every visitor, and use a licensed market data feed for anything people trade on.

OpenUI Cloud stores each dashboard's definition, not its data: numbers reach the browser only through `/api/interpreter`, from your server.

## Verify

```bash
npm run verify
```

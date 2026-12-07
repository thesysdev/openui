# OpenUI + Angular

A chat app where the model answers with live Angular components (cards, stats, tables, charts and forms) that render while the response streams in. Built with [`@openuidev/angular-lang`](../../../packages/angular-lang/), [spartan/ui](https://spartan.ng) on Tailwind CSS v4, and a small Node server.

## How it works

1. `POST /api/chat` (`server/index.mjs`) sends the thread to OpenUI Cloud with the component library as the managed prompt, runs the app tools, and streams the answer (see [Backend](#backend)).
2. The model writes OpenUI Lang, `root = Stack(...)` first.
3. `<openui-renderer>` parses the stream and renders the components as each line arrives.
4. Buttons send follow-up turns. A form's primary button validates the fields first, then sends the form values with the message.

## Run

Requires Node.js 22.22.3+, 24.15.0+ or 26, and pnpm 10.

Until `@openuidev/angular-lang` 1.3.0 is published on npm, this example links the package in this repo. Build it once from the repo root:

```bash
pnpm install --frozen-lockfile --filter @openuidev/angular-lang...
pnpm --filter @openuidev/angular-lang... run build
```

Then, from this directory:

```bash
pnpm install --ignore-workspace
cp .env.example .env   # then add your key
pnpm dev
```

Open [http://localhost:4200](http://localhost:4200). `pnpm dev` runs the API on `API_PORT` (default 4300) and `ng serve` on `PORT` (default 4200), which proxies `/api` to it. For production, run `pnpm build`, then `pnpm start` serves the app and the API on `PORT`.

## Environment

| Variable         | Description                                                                                               |
| :--------------- | :-------------------------------------------------------------------------------------------------------- |
| `THESYS_API_KEY` | OpenUI Cloud key ([console.thesys.dev/keys](https://console.thesys.dev/keys), or `pnpm generate:apiKey`). |

## Project structure

```
server/
├── index.mjs             # POST /api/chat (OpenUI Cloud Completions proxy + app tools); `pnpm start` also serves dist
└── *.ts                  # env, cloud prompt, app tools and the tool loop
src/styles.css            # Tailwind + spartan/ui theme (follows the system light/dark setting)
src/app/
├── app.ts                # The chat page from spartan/ui message, message-scroller, bubble and marker
├── shell/                # Composer, the action handler and the TanStack AI fetcher
└── openui/
    ├── components/       # One <name>.schema.ts (zod props) + <name>.ts (Angular view) per component
    ├── component-specs.ts# Every spec in prompt order (read by the server)
    ├── library.ts        # createLibrary with the 13 components
    └── prompt-options.ts # Preamble, rules and examples of the system prompt
libs/ui/                  # spartan/ui helm components (@spartan-ng/helm/*), chat ones included
```

## Backend

`server/index.mjs` works like the React examples (`examples/design-systems/shadcn`):

1. It calls OpenUI Cloud's Chat Completions API (`https://api.thesys.dev/v1/embed`) through the `openai` SDK with `THESYS_API_KEY` and the model `google/gemini-3.6-flash-free` (`server/env.ts`).
2. The system prompt is Cloud's managed prompt block: `generateSystemPrompt({ cloud: true, library, promptOptions })` in `server/cloud-prompt.ts`.
3. The app's mock tools (`get_weather`, `get_stock_price`, `search_web` in `server/app-tools.ts`) run on the server in `runChatToolLoop` (`server/tool-loop.ts`) until the model answers.
4. Only the answer text streams back, as Chat Completions SSE: `data: <chunk>` frames, then `data: [DONE]`. If the run fails before the first chunk (a rejected key, a rate limit), the route answers with that HTTP status and `{ "error": "..." }` instead.

The page keeps the chat with TanStack AI (`injectChat` from `@tanstack/ai-angular`: messages, send, stop, loading, error and retry). Its `fetcher` (`src/app/shell/stream.ts`) posts the thread as `{ messages: [{ role, content }] }` and turns each SSE chunk's text into a TanStack text event.

## Add a component

1. Add `src/app/openui/components/my-thing.schema.ts` with its zod schema and spec: `export const myThingSpec = { name, description, props: myThingSchema }`. The key order is the argument order in OpenUI Lang. Add the spec to `component-specs.ts` and the schema to the children of the containers that may hold it.
2. Add the view in `my-thing.ts` with `readonly props = input.required<z.infer<typeof myThingSchema>>()` and export `defineComponent({ ...myThingSpec, component: MyThingView })`. Render children with `<openui-render-node [value]="props().children" />`.
3. Add it to `createLibrary` in `library.ts`. The model sees it on the next request.

Schemas live in their own files because the server is plain Node: it imports them to build the system prompt but cannot load Angular components.

More spartan/ui components: `npx ng g @spartan-ng/cli:ui <name>` (after `pnpm add -D @spartan-ng/cli`) copies them into `libs/ui` and adds the import path to `tsconfig.json`.

## Verify

```bash
pnpm verify   # typecheck, lint and build
```

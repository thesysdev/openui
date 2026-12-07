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
└── *.ts                  # env, cloud prompt and app tools
src/styles.css            # Tailwind + spartan/ui theme (follows the system light/dark setting)
src/app/
├── app.ts                # The chat page from spartan/ui message, message-scroller, bubble and marker
├── shell/                # Composer, the action handler and the TanStack AI fetcher
└── openui/
    ├── definitions.ts    # Each component's props schema, name and description; prompt options
    ├── library.ts        # createLibrary with the 13 components
    └── components/       # One Angular view per component
libs/ui/                  # spartan/ui helm components (@spartan-ng/helm/*), chat ones included
```

## Backend

`server/index.mjs` works like the cookbook examples (`examples/cookbooks/booking-assistant`):

1. It calls OpenUI Cloud's Chat Completions API (`https://api.thesys.dev/v1/embed`) through the `openai` SDK with `THESYS_API_KEY` and the model `google/gemini-3.6-flash-free` (`server/env.ts`).
2. The system prompt is Cloud's managed prompt block: `generateSystemPrompt({ cloud: true, library, promptOptions })` in `server/cloud-prompt.ts`.
3. The app's mock tools (`get_weather`, `get_stock_price`, `search_web` in `server/app-tools.ts`) run through the `openai` SDK's `client.chat.completions.runTools()`, which runs the tools the model calls and repeats until it answers, as the cookbook examples do.
4. The route returns the runner's stream (`runner.toReadableStream()`): every completion's chunks, one JSON object per line. If the run fails before the first chunk (a rejected key, a rate limit), the route answers with that HTTP status and `{ "error": "..." }` instead.

The page keeps the chat with TanStack AI (`injectChat` from `@tanstack/ai-angular`: messages, send, stop, loading, error and retry). Its `fetcher` (`src/app/shell/stream.ts`) posts the thread as `{ messages: [{ role, content }] }` and turns the chunks' text into TanStack text events.

## Add a component

1. Add its props schema and a `definitions` entry (name, description, schema) in `definitions.ts`. Positional arguments follow the schema's key order. Add the schema to a parent's children union (e.g. `StackSchema`).
2. Add the view in `components/my-thing.ts` with `readonly props = input.required<z.infer<typeof MyThingSchema>>()` and export `defineComponent({ ...definitions.MyThing, component: MyThingView })`. Render children with `<openui-render-node [value]="props().children" />`.
3. Add it to `createLibrary` in `library.ts`. The model sees it on the next request.

`definitions.ts` imports no Angular components, because the plain Node server builds the prompt from it.

More spartan/ui components: `npx ng g @spartan-ng/cli:ui <name>` (after `pnpm add -D @spartan-ng/cli`) copies them into `libs/ui` and adds the import path to `tsconfig.json`.

## Verify

```bash
pnpm verify   # typecheck, lint and build
```

# OpenUI + Vue

A chat app where the assistant answers with live UI (stats, charts, tables, callouts and forms), rendered by [`@openuidev/vue-lang`](../../../packages/vue-lang/) while the answer streams.

Built with [Nuxt 4](https://nuxt.com), [shadcn-vue](https://www.shadcn-vue.com) with Tailwind CSS v4 (its chat components for the page: Message Scroller, Message, Bubble, Input Group), and [Chart.js](https://www.chartjs.org).

## How it works

1. `server/api/chat.post.ts` sends the thread to OpenUI Cloud with the component library as the managed prompt, runs the app tools, and streams the answer (see [Backend](#backend)).
2. The model writes OpenUI Lang; `<Renderer.Root>` in each assistant message (`app.vue`) parses it on every chunk and renders the components in `app/components/openui/`.
3. Buttons run their action: `@ToAssistant(...)` sends a new user turn with the form values attached (`buildMessage` in `app/lib/chat.ts`); `@OpenUrl(...)` opens a tab.

## Run

Until `@openuidev/vue-lang` 1.3.0 is on npm, this example links the workspace packages, so build them first. From the repository root:

```bash
pnpm install --frozen-lockfile --filter @openuidev/vue-lang...
pnpm --filter @openuidev/vue-lang... run build
```

Then from this folder (Node.js 22.22+ or 24.15+):

```bash
pnpm install --ignore-workspace
cp .env.example .env   # then add your key
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). `pnpm verify` runs the typecheck, lint and build.

## Environment

| Variable         | Description                                                                                      |
| :--------------- | :----------------------------------------------------------------------------------------------- |
| `THESYS_API_KEY` | OpenUI Cloud key ([console.thesys.dev/keys](https://console.thesys.dev/keys), or `pnpm generate:apiKey`). |

## Project structure

```
app/
├── app.vue                    # The chat page from shadcn-vue chat components; assistant messages render the Renderer
├── components/
│   ├── openui/
│   │   ├── definitions.ts     # Each component's props schema, name and description; prompt options
│   │   ├── library.ts         # The Renderer's library: definitions + Vue views
│   │   └── *.vue              # One view per component
│   └── ui/                    # shadcn-vue components
└── lib/                       # Action handling, the stream reader (stream.ts), markdown
server/
├── api/chat.post.ts           # OpenUI Cloud Completions proxy + app tools
└── lib/                       # env, cloud prompt and app tools
```

`definitions.ts` imports no `.vue` files, because the server builds the prompt from it.

## Backend

`server/api/chat.post.ts` works like the cookbook examples (`examples/cookbooks/booking-assistant`):

1. It calls OpenUI Cloud's Chat Completions API (`https://api.thesys.dev/v1/embed`) through the `openai` SDK with `THESYS_API_KEY` and the model `google/gemini-3.6-flash-free` (`server/lib/env.ts`).
2. The system prompt is Cloud's managed prompt block: `generateSystemPrompt({ cloud: true, library, promptOptions })` in `server/lib/cloud-prompt.ts`.
3. The app's mock tools (`get_weather`, `get_stock_price`, `search_web` in `server/lib/app-tools.ts`) run through the `openai` SDK's `client.chat.completions.runTools()`, which runs the tools the model calls and repeats until it answers, as the cookbook examples do.
4. The route returns the runner's stream (`runner.toReadableStream()`): every completion's chunks, one JSON object per line. If the run fails before the first chunk (a rejected key, a rate limit), the route answers with that HTTP status and `{ "error": "..." }` instead.

The page keeps the chat with TanStack AI (`useChat` from `@tanstack/ai-vue`: messages, send, stop, loading, error and retry). Its `fetcher` (`app/lib/stream.ts`) posts the thread as `{ messages: [{ role, content }] }` and turns the chunks' text into TanStack text events.

## Adding a component

1. Add its props schema and a `definitions` entry (name, description, schema) in `definitions.ts`. Positional arguments follow the schema's key order.
2. Write the view, `app/components/openui/YourComponent.vue`: `defineProps<ComponentRenderProps<typeof YourComponentSchema>>()`, read `p.props`, and render children with `<RenderNode :value="p.props.children" />`. A form field binds `v-model` to `useStateField(() => p.props.name).value`.
3. Add `defineComponent({ ...definitions.YourComponent, component: YourComponent })` to `library.ts`, and the schema to a parent's children union (e.g. `StackSchema`).

The system prompt picks it up on the next request.

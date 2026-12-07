# OpenUI + Svelte

A chat app where the model answers with live Svelte components (cards, stats, tables, charts, forms) that render while the response streams in. Built with SvelteKit, [shadcn-svelte](https://shadcn-svelte.com) and [`@openuidev/svelte-lang`](../../../packages/svelte-lang/README.md).

## Prerequisites

- Node.js 20+
- pnpm 10
- An OpenUI Cloud API key ([console.thesys.dev/keys](https://console.thesys.dev/keys))

## Run

Until `@openuidev/svelte-lang` 1.3.0 is published on npm, this example links the packages in this repo. Build them once from the repo root:

```bash
pnpm install --frozen-lockfile --filter @openuidev/svelte-lang...
pnpm --filter @openuidev/svelte-lang... run build
```

Then, from this example directory:

```bash
pnpm install --ignore-workspace
cp .env.example .env   # then add your key
pnpm dev
```

Open [http://localhost:5173](http://localhost:5173). The dev server uses `PORT` when it is set.

## Environment

| Variable         | Description                                                                                      |
| :--------------- | :----------------------------------------------------------------------------------------------- |
| `THESYS_API_KEY` | OpenUI Cloud key ([console.thesys.dev/keys](https://console.thesys.dev/keys), or `pnpm generate:apiKey`). |

## Project structure

```
src/
├── routes/
│   ├── +page.svelte             # The chat page, built from shadcn-svelte's chat components
│   └── api/chat/+server.ts      # OpenUI Cloud Completions proxy + app tools
└── lib/
    ├── server/                  # env, cloud prompt and app tools
    ├── chat/                    # The action handler and the stream reader
    ├── openui/
    │   ├── library.ts           # The component library and prompt options
    │   └── components/          # One .svelte file per component; each exports its own schema
    └── components/ui/           # shadcn-svelte components (message-scroller, message, bubble, input-group, ...)
```

## Backend

`src/routes/api/chat/+server.ts` works like the cookbook examples (`examples/cookbooks/booking-assistant`):

1. It calls OpenUI Cloud's Chat Completions API (`https://api.thesys.dev/v1/embed`) through the `openai` SDK with `THESYS_API_KEY` and the model `google/gemini-3.6-flash-free` (`src/lib/server/env.ts`).
2. The system prompt is Cloud's managed prompt block: `generateSystemPrompt({ cloud: true, library, promptOptions })` in `src/lib/server/cloud-prompt.ts`.
3. The app's mock tools (`get_weather`, `get_stock_price`, `search_web` in `src/lib/server/app-tools.ts`) run through the `openai` SDK's `client.chat.completions.runTools()`, which runs the tools the model calls and repeats until it answers, as the cookbook examples do.
4. The route returns the runner's stream (`runner.toReadableStream()`): every completion's chunks, one JSON object per line. If the run fails before the first chunk (a rejected key, a rate limit), the route answers with that HTTP status and `{ "error": "..." }` instead.

The page keeps the chat with TanStack AI (`createChat` from `@tanstack/ai-svelte`: messages, send, stop, loading, error and retry). Its `fetcher` (`src/lib/chat/stream.ts`) posts the thread as `{ messages: [{ role, content }] }` and turns the chunks' text into TanStack text events.

## Add a component

1. Create `src/lib/openui/components/YourComponent.svelte`. Export its props schema from `<script module>`; the key order is the argument order in OpenUI Lang:

   ```svelte
   <script module lang="ts">
     import { z } from "zod/v4";
     export const schema = z.object({ title: z.string(), children: z.array(z.unknown()) });
   </script>

   <script lang="ts">
     import type { ComponentRenderProps } from "@openuidev/svelte-lang";
     let { props, renderNode }: ComponentRenderProps<typeof schema> = $props();
   </script>

   <section><h3>{props.title}</h3>{@render renderNode(props.children)}</section>
   ```

   Read the streaming state and fire actions through `const ui = getOpenUIContext()` (`ui.isStreaming`, `ui.triggerAction`), and the enclosing form's name with `getFormName()`. A field keeps its value with `createStateField(() => props.name)` and binds it with `bind:value={field.value}`.
2. Register it in `src/lib/openui/library.ts`: `import YourComponent, { schema as YourComponentSchema } from "./components/YourComponent.svelte"` and `defineComponent({ name, props: YourComponentSchema, description, component: YourComponent })`. Add its schema to the children of the containers that may hold it (Stack, Card, Row).

The server builds the system prompt from the library, so the model sees the new component on the next request. To build on a library instead of editing it, use `library.extend({ components: { add: [MyComponent] } })`.

See the [`@openuidev/svelte-lang` README](../../../packages/svelte-lang/README.md) for the full API.

## Verify

```bash
pnpm verify   # typecheck, lint and build
```

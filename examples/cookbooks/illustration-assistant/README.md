# Illustration assistant

Ask a question that has a picture and a number in the answer. The reply is one
generated page: prose, an illustration and a chart, each part fetched by the
model's own tool calls while the answer streams.

```
What is a sheep? How do their numbers in New Zealand compare to people?
```

![The demo answering the sheep question: a title, a lead paragraph, a row of
quick-fact badges, then two cards — an illustration card carrying the image
the model asked for, and an evidence card carrying two register figures, a
donut chart and the source. The illustration is the mock placeholder, not a
real generated image.](public/demo-answer.png)

Neither the image nor the figures are pre-baked: both arrive from `Query()` calls the
model wrote into its own program, mid-stream. What it composes is two cards:

```
Title("A sheep in New Zealand", "2xl")
Text(lead paragraph, "lg")
Row([Badge("Wool producer"), Badge("Farm animal"), Badge("Fleeces up to 5 kg")])

┌ Card ─────────────────────────── the illustration card ┐
│   [ Image(illustrate(tool) → url, alt) ]                │
│   Text("A sheep standing in a green meadow, …")         │
└─────────────────────────────────────────────────────────┘
Divider()
Title("Numbers compared to people", "md")
┌ Card ───────────────────────────── the evidence card ┐
│   Grid([ 23.6M / Sheep, 2024 ] [ 5.3M / People, 2024 ]) │
│   [ donut chart: sheep 81.7%, people 18.3% ]            │
│   Caption("Source: Stats NZ, Agricultural Production Survey.") │
└─────────────────────────────────────────────────────────┘
Text("Want to explore animal populations in Australia?", "sm", "muted")
```

## Run

Requirements: Node.js 22.13+ and npm.

```bash
npm install
cp .env.example .env.local   # then set OPENAI_API_KEY
npm run dev
```

Open <http://127.0.0.1:3000>. Defaults to `https://api.openai.com/v1` and
`gpt-5.5`; point `OPENAI_BASE_URL` and `OPENUI_MODEL` at any
OpenAI-compatible Chat Completions endpoint to use another provider.

Try:

- "What is a sheep? How do their numbers in New Zealand compare to people?"
- "Draw me a sheep." By default `illustrate` runs the procedural SVG
  generator — a labelled schematic, honestly not a generated picture, and a
  stand-in for a real text-to-image backend. Set `ILLUSTRATE_PROVIDER=openai`
  (with `OPENAI_API_KEY` and `OPENAI_IMAGE_MODEL`) to use the OpenAI Images
  API instead, or swap in any generator you like: it's one function body in
  `src/lib/tools.ts` and nothing downstream changes.
- "Kangaroos against Australians, please." Same recipe, the other country.

## How it works

The model writes an [OpenUI Lang](https://www.openui.com) program and streams
it as text. Parts of that program are `Query()` calls: the model decides a
picture belongs in the answer, writes the tool call, and keeps writing the rest
of the page. The renderer runs each call against a host function map and swaps
the result in, so the illustration and the chart arrive mid-stream as ordinary
typed nodes — beside the `Title`, the `Text` and the `Caption`, inside the same
`Card` — rather than as an attachment bolted onto a chat message.

1. `src/lib/tools.ts` — the two host functions, `illustrate` and
   `animalPopulation`, with the JSON schemas the model sees. `illustrate`
   dispatches on `ILLUSTRATE_PROVIDER`: `svg` (default) draws a procedural
   labelled schematic; `openai` calls the OpenAI Images API; a selected
   provider whose key is missing serves the "no image provider" fallback.
   `animalPopulation` returns baked-in figures from Stats NZ and the
   Australian DCCEEW. Swapping in any other generator is one function body.
2. `src/lib/prompt.ts` — the system prompt. Most of it is the library's own
   prompt options; the rules below them are what make the answer a composed page
   (two cards — an illustration card that carries the `Image` from `illustrate`,
   and an evidence card that carries the register figures, the chart for shares
   and a caption naming the source) instead of chat prose with a picture
   behind it. `src/lib/composition.ts` is the worked example those rules teach,
   and `src/lib/__tests__/composition.test.tsx` renders it against the real
   library to pin the shape (unit tests, no screenshots).
3. `src/components/illustration-message.tsx` — the one integration point. The
   stock `GenUIAssistantMessage` does not accept a `toolProvider`, so a
   self-hosted app supplies its own `AssistantMessage` component and passes the
   function map to `Renderer`. The rest of the file mirrors the stock component.
4. `src/app/api/chat/route.ts` — proxies Chat Completions and re-emits the
   chunks as NDJSON, which `openAIReadableStreamAdapter()` reads.

`src/generated/` is built by `npm run generate` (the library spec) and
`npm run generate:promptOptions`; both run before `dev` and `build`.

## Notes

- Illustration URLs may be absolute `http(s)` or `data:` URIs. `Image` runs
  its `src` through `mediaUrl()`, which accepts exactly those (since #1766);
  a relative path renders the empty placeholder rather than an error.
- `Badge` colors are their own short list (`neutral`, `info`, `success`,
  `warning`, `danger`, `purple`, `pink`); the chart and text colors are not
  valid there.
- `npm run verify` runs the unit tests and builds the app, which are the
  checks this example passes in CI.

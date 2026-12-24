# Item Forge

A runnable companion to the [Item Forge cookbook](https://www.openui.com/cookbooks/item-forge). Describe a game prop and the assistant forges it with Bob over MCP: the model writes a Bob-Pipe script, and Bob checks every part (faces, watertight, pieces, genus, volume, bounding box), exports a GLB and STL, and renders a preview PNG. The chat shows each attempt as an item card with the preview and stats; **Inspect in 3D** opens a three.js panel with the part table and downloads.

![The demo answering "create a diamond pig": the chat shows an artifact card with Bob's rendered preview of the pig, the assistant's explanation, the check stats, and follow-up buttons; the side panel shows the same GLB in the three.js viewer with the 15-part table and GLB/STL downloads.](public/demo-answer.png)

The assistant reads Bob's checks and corrects its own script until each part is a single closed solid. It runs on Next.js, Agent Interface, OpenUI Gateway, the Vercel AI SDK, Bob's MCP server, and three.js.

## Run

Requirements: Node.js 22.13+ and npm, plus a running Bob MCP server. This is a standalone example outside the package workspace.

```bash
npm ci
```

Mint a `THESYS_API_KEY` into `.env.local`, or create one in the [Thesys Console](https://console.thesys.dev/keys) and add it there yourself:

```bash
npm run generate:apiKey
```

Point the example at your Bob deployment in the same `.env.local`:

- `BOB_MCP_URL` is Bob's MCP Streamable HTTP endpoint; the default is `http://127.0.0.1:35014/mcp`.
- `BOB_OUT_DIR` is the host directory that Bob's `/work` maps to; the default is `/data/stage-bob`. The server reads the PNG, GLB, and STL Bob writes there.

Optional `OPENUI_MODEL` selects a supported `provider/model` identifier; the default is `openai/gpt-5.5`.

```bash
npm run dev
```

Open http://localhost:3000. To use another port, run `npm run dev -- --port 3001`.

Try:

- “Forge a tall faceted mana crystal for my RPG, glowing teal.” An item card arrives with Bob's preview, `80 faces`, `solid`, and `1 part`; **Inspect in 3D** opens the panel. Then ask “Add a brass base to the crystal.”: the model edits the full script, Bob checks each part again, and the base appears in the part table.
- “Build a sturdy treasure chest with iron bands.” The model forges, reads Bob's checks, fixes warnings, and produces a new card.
- “Make a low-poly tree for a forest level.” The model forges a new prop from scratch and returns its checks.

## How it works

1. Agent Interface sends the thread's messages to `/api/chat` with `vercelAIAdapter()`.
2. The chat route calls OpenUI Gateway through the Vercel AI SDK's `streamText`, with the `forge_item` tool and `forgePrompt()` as the system prompt.
3. `forge_item` calls Bob MCP's `eval` tool with `out` for the GLB and STL and `scene: true`, then `render` with `preview: true` and `show: 0`. Bob's report text is parsed into per-part checks and warnings.
4. When the report is ok, the server reads the PNG, GLB, and STL from `BOB_OUT_DIR`, stores them in a `globalThis`-anchored in-memory map keyed by the result id (at most 20 entries, oldest put evicted first), and returns `/api/forge/[id]/model.*` URLs. `/api/forge/[id]/[file]` validates the UUID and file name, serves the bytes with a private one-hour cache, and returns 404 for anything else.
5. The result returns to the browser through `vercelAIAdapter()`. Agent Interface matches it to the artifact renderer registered in `artifactRenderers`, which draws the inline card (preview, stats, **Inspect in 3D**) and the panel (three.js viewer, part table, GLB/STL downloads).
6. The three.js panel imports `three`, `GLTFLoader`, `OrbitControls`, and `RoomEnvironment` lazily after a WebGL probe. An environment map and tone mapping give glass, crystal, and emissive materials light to refract and glow; Bob's material `extras` (`bob_shader`, `bob_color`, `bob_color2`, `bob_scale`) are turned into a generated tiling texture with box-projected UVs, so procedural shaders such as marble, wood, and brick appear approximately in 3D. Without WebGL, or if the GLB fails to load, it falls back to Bob's PNG.

`forge_item` is an AI SDK function tool executed by the server, not an OpenUI `Query` or `Mutation` expression, because it runs Node code that speaks MCP and reads files from disk. The example uses the Vercel AI SDK transport rather than the OpenAI SDK `runTools()` transport in the other cookbooks because `vercelAIAdapter()` emits `TOOL_CALL_RESULT` with the tool's response, which the artifact renderer's parser reads. The OpenAI SDK adapter does not emit that chunk for server-run tools.

## Files

| File                                                                                                       | Purpose                                                                        |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `src/lib/bob.ts`                                                                                           | Bob MCP client, report parsers, and `BOB_MCP_URL` / `BOB_OUT_DIR`              |
| `src/lib/solid.ts`                                                                                         | `isForgeSolid()`: every part watertight, one piece, more than zero faces       |
| `src/lib/forge-store.ts`                                                                                   | `globalThis`-anchored in-memory store (20 entries) for PNG/GLB/STL bytes       |
| `src/lib/forge-item.ts`                                                                                    | `forgeItemInputSchema`, `ForgeResult`, and `forgeItem()`                       |
| `src/lib/chat-tools.ts`                                                                                    | AI SDK `forge_item` tool description and factory                               |
| `src/library.ts`                                                                                           | OpenUI CLI spec entry: the Intelligent UI library and prompt options           |
| `src/lib/prompt.ts`                                                                                        | `forgePrompt()`: rules, Bob-Pipe cheat sheet, and an example answer            |
| `src/app/api/chat/route.ts`                                                                                | `streamText` route with `forge_item` and step cap                              |
| `src/app/api/forge/[id]/[file]/route.ts`                                                                   | Serves stored PNG/GLB/STL with UUID and file-name validation                   |
| `src/forge-artifact.tsx`                                                                                   | `defineArtifactRenderer`: inline preview card and actual panel                 |
| `src/components/forge-image.tsx`                                                                           | Image element with a missing-asset fallback                                    |
| `src/components/forge-viewer.tsx`                                                                          | Lazy three.js GLB viewer: environment lighting, Bob shaders, PNG fallback      |
| `src/lib/bob-shader.ts`                                                                                    | Reads Bob shader extras from GLBs and generates tiling textures and UVs        |
| `src/components/forge-chat.tsx`                                                                            | Agent Interface, transport, artifact renderers, and starters                   |
| `src/lib/local-storage.ts`                                                                                 | `localStorage` chat storage (`openui-item-forge`)                              |
| `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/styles.css`                                             | App shell, metadata, and styles                                                |
| `package.json`, `next.config.ts`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, `src/test/setup.ts` | Standalone app scaffold and test harness                                       |
| `src/lib/testing/mock-bob.ts`                                                                              | `createMockBob()`, used only by tests                                          |
| `src/lib/__fixtures__/*.txt`                                                                               | Recorded/synthetic Bob report texts for parser tests                           |
| `src/lib/__tests__/*.test.ts`, `src/forge-artifact.test.tsx`                                               | Vitest tests for the parsers, store, tool, route, prompt, shader, and renderer |

`npm run generate` creates the ignored component specification before dev, test, build, and verify. The server passes that specification to `generateSystemPrompt()`, and Agent Interface renders responses with the same `@openuidev/intelligent-ui-library` library.

## Bob

This example assumes a live Bob MCP deployment. Bob is 3D modeling with parametric scripts and path-traced rendering, published at [github.com/Bndrwe/bob](https://github.com/Bndrwe/bob). This example does not bundle or host Bob.

- `BOB_MCP_URL` selects Bob's MCP endpoint (default `http://127.0.0.1:35014/mcp`). The client connects with the MCP SDK's Streamable HTTP transport and calls Bob's `eval` and `render` tools.
- `BOB_OUT_DIR` is the host path mapped to Bob's `/work`. After Bob writes `<base>.png`, `<base>.glb`, and `<base>.stl`, the server reads them from here. The GLB is always requested with `scene: true` so material colors survive the export.

Assets live only in memory. Stored cards survive in `localStorage`, but assets vanish on a server restart or when evicted past 20 entries. An image that no longer resolves shows “Model image no longer available”, and the panel's GLB request returns 404. Reloading the thread does not re-run Bob.

A Bob failure (a script error or a failed render) comes back as a normal `forge_item` result with `error` and no asset URLs, so the renderer draws an error card. A transport failure, such as Bob MCP being unreachable, throws out of the tool so the run surfaces a tool error instead of a fake artifact.

## Verify

```bash
npm run verify
```

`verify` generates the component specification, runs the Vitest suite, and runs a production build with type checking. It needs no credentials and no Bob server: the tests use a mock `BobClient` (`createMockBob()` or inline doubles) and never call the network or Bob. Live Bob MCP access (`createMcpBob()`) is exercised only by manual runs.

## Extend it

- Change the checks or the part table by extending `BobPart` and `parseEvalReport()` in `src/lib/bob.ts`; the card summary, panel table, and prompt rule read the same fields.
- Register more artifact renderers in `artifactRenderers` in `src/components/forge-chat.tsx`; each is a `defineArtifactRenderer()` keyed to a tool name.
- Replace the in-memory store with object storage or a database in `src/lib/forge-store.ts` and keep the `/api/forge/[id]/[file]` contract; the renderer only needs the URLs in the result.
- Swap `localStorageChat` for another `ChatStorage` to persist threads outside the browser.
- To forge something else, change the Bob-Pipe guidance and example in `src/lib/prompt.ts`; the tool description in `src/lib/chat-tools.ts` stays the contract.

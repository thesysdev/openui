# @openuidev/lang-core

## 1.4.3

No changes in this release.

## 1.4.2

### Patch Changes

- [#2056](https://github.com/thesysdev/openui/pull/2056) [`d66a63f`](https://github.com/thesysdev/openui/commit/d66a63fa34554c5174103bbd13885f35dab9be65) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `refresh()` in Vue, Svelte and Angular, as in react-lang: it runs every query again, keeping the filters and the data on screen, and does nothing while one is still loading. Read it next to `retry` from `useRendererQuery()`, `getRendererQuery()` or `injectRendererQuery()`. It is undefined when the program has no Query, so a refresh button can hide itself.

## 1.4.1

### Patch Changes

- [#2047](https://github.com/thesysdev/openui/pull/2047) [`59b7292`](https://github.com/thesysdev/openui/commit/59b72928e801cef1ca2b93b74775a9843a4569b7) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - An open dashboard has a Refresh button in its bar. It runs the dashboard's queries again without a model call, and keeps the filters and the data on screen while they run. Its icon spins meanwhile, with "Loading data…" beside it, in place of the bar's separate loader. New `RefreshButton` slot, and `refresh()` on `useArtifactRenderer()` for your own header. In react-lang, `useRendererQuery()` has a `refresh()` that runs every query again, undefined without one, which react-ui now needs (react-lang >=1.3.2).

  Fixes for queries that run again:

  - A query that reads another's result waits for it, instead of running twice.
  - The error in the bar follows each query: it stays while any query is failing, and is gone once the filter or the dashboard it belongs to is.
  - A dashboard opened again on the same page starts from its latest results, not the ones it first loaded.
  - `retry()` does nothing when no query failed.

  The dashboard library's `promptOptions` now require a refresh interval on every query.

## 1.4.0

### Minor Changes

- [#2002](https://github.com/thesysdev/openui/pull/2002) [`4c1d477`](https://github.com/thesysdev/openui/commit/4c1d477677cb0f9a4d876f0dbe0e4906bc73a29a) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - The system prompt now describes the library completely, so a server can read the library back from it.

  - Signatures print `| null` for nullable props, so a required nullable prop such as `Stat(value: number | null)` is no longer shown as optional. `?` now means only "may be left out" (optional or has a default).
  - Defaults print after the type when they fill a left-out prop: `type?: "single" | "multiple" = "multiple"`. A function default that returns a new value on each read (a random id, a counter) is not printed. A default computed from the clock may still be printed with its value when the prompt is built; use `.optional()` and fill it in the component to keep the prompt stable.
  - Named types (`tagSchemaId`, such as `Format`) are defined once under `### Types`, after the component list.
  - A union inside an array is in parentheses, also when it comes from `| null`: `(number | null)[]`.
  - Group notes follow a blank line after the group's signatures.
  - `z.null()` prints `null` instead of `any`, and nullable function results print `| null`.
  - Function and action signatures print named types inline, as their JSON schema already does.
  - `library.prompt()` no longer depends on every prop having a JSON schema form: a `z.date()` prop still prints as `any`.
  - The parser accepts `null` for a required prop whose schema allows it (`z.number().nullable()`), instead of reporting `null-required` and dropping the component. Leaving the prop out is still `missing-required`. A nullable prop with a default now keeps an explicit `null` instead of taking the default, as zod does. Function and action arguments follow the same rule when the call runs.

### Patch Changes

- [#2005](https://github.com/thesysdev/openui/pull/2005) [`30eaeb6`](https://github.com/thesysdev/openui/commit/30eaeb604a2d91ea497cf1f4c7a7c80005f8e0ca) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - `generateSystemPrompt({ cloud: true })` is deprecated. Remove `cloud: true` and pass your `library`: the prompt is then the same as with any other provider, and OpenUI Gateway reads the library from it. `instructions` now works without `cloud: true` too, appended after the prompt. Before, it was dropped. `cloud: true` still works and is removed at the next major.

  `generateSystemPrompt({ library: spec })` now uses the prompt options inside a spec that `openui generate --spec` wrote, as `cloud: true` already does. Before, they were dropped unless passed separately as `promptOptions`. Options passed as `promptOptions` override the spec's key by key.

- [#2048](https://github.com/thesysdev/openui/pull/2048) [`95a0dcf`](https://github.com/thesysdev/openui/commit/95a0dcf6c809c382ddb5fdecfa3445447e9ee973) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `mergeStatements` keeps statements that only a `$state` default references. They were removed as unreachable, which left the default unresolved.

## 1.3.1

### Patch Changes

- [#1974](https://github.com/thesysdev/openui/pull/1974) [`6f944ef`](https://github.com/thesysdev/openui/commit/6f944efdde20402dec478b871ded52349c5b81c3) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `generateSystemPrompt({ cloud: true })` and Python's `generate_system_prompt` now send a spec's own `promptOptions` (written by `openui generate --spec`) as `systemPromptOptions` instead of inside `chatLibrary`, where OpenUI Cloud rejected it. Passing prompt options in both the spec and the option now throws.

## 1.3.0

### Minor Changes

- [#1800](https://github.com/thesysdev/openui/pull/1800) [`560f24d`](https://github.com/thesysdev/openui/commit/560f24ddd3161884d2c65f0011e9f852b6a20221) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - New entry `@openuidev/lang-core/runtime`: the renderer runtime (parsing, Cloud bundles, state, queries, mutations, actions and error collection for one rendered message) that the Vue, Svelte and Angular renderers are built on, with `rendersSame`, `createFieldValidator` and `reactive`.

  `createRendererRuntime({ library, initialState, toolProvider, callbacks })` returns a runtime with `render(response, isStreaming)` (memoized `{ view, tree }`), `mount`, `commit`, `unmount`, `subscribe`, `retry`, `getParseResult`, `setRenderError` and `reportOnServer`. The entry resolves through `exports` (and `typesVersions` for types); tools that ignore `exports`, such as webpack 4 or Jest before 28, cannot load it.

### Patch Changes

- [#1800](https://github.com/thesysdev/openui/pull/1800) [`560f24d`](https://github.com/thesysdev/openui/commit/560f24ddd3161884d2c65f0011e9f852b6a20221) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - `library.extend`'s no-content-slot error says a content slot is a union of components (or an optional or array of one) and suggests `z.union`.

- [#1841](https://github.com/thesysdev/openui/pull/1841) [`41b0cbf`](https://github.com/thesysdev/openui/commit/41b0cbf6e1f97e733041c43f3720cd1c5692e559) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - `library.extend` with slots or overrides works on every zod in the peer range (`^3.25.0 || ^4.0.0`); it called `z.util.mergeDefs`, which zod only has from 4.0.8.

- [#1846](https://github.com/thesysdev/openui/pull/1846) [`fd88769`](https://github.com/thesysdev/openui/commit/fd88769bc0af634e3c845918dd3c49187104d10a) Thanks [@ankit-thesys](https://github.com/ankit-thesys)! - Renderer runtime: passing a new `initialState` to a mounted renderer no longer fires `onStateUpdate`. It used to fire once with a mixed snapshot: the new form values next to the old `$` bindings.

- [#1856](https://github.com/thesysdev/openui/pull/1856) [`026b3d6`](https://github.com/thesysdev/openui/commit/026b3d6e57e47c9cdc6fcfc1905210c863f10296) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Drop the `ci-info` dependency; CI detection for telemetry is now built in.

- [#1806](https://github.com/thesysdev/openui/pull/1806) [`4cabaf6`](https://github.com/thesysdev/openui/commit/4cabaf6e3c8e572fb977062191d663e7b760e5fa) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - A `$defs` entry in `LibrarySpec` / `LibraryJSONSchema` may use any JSON Schema keyword (`oneOf`, `enum`, `allOf`, `id`), so a generated `spec.json` with such a named type imports as `LibrarySpec` without a cast.

## 1.2.1

### Patch Changes

- [#1804](https://github.com/thesysdev/openui/pull/1804) [`c7d45b6`](https://github.com/thesysdev/openui/commit/c7d45b6923be9fc84ecb50c2c1a3e789051eb5ae) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - JSONSchemaDef.type accepts a type array, so a generated spec with a named union type-checks as LibrarySpec.

## 1.2.0

### Minor Changes

- [#1544](https://github.com/thesysdev/openui/pull/1544) [`cebe02b`](https://github.com/thesysdev/openui/commit/cebe02b1c38eb7177a69d49fd7cf10a5f8a20b66) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Show where a live artifact's numbers come from. `LiveArtifactRenderer` takes `enableProvenance`: the bar gets an inspect toggle (`ProvenanceToggle`), a click on a component or a number while inspecting selects it instead of acting, and `Provenance` shows your panel for it. By default it shows a Sources panel docked beside the dashboard, opened by the bar's "Sources" button: every query, and for a click its query, result and formula; pass `describeSource` to `Provenance` to name your tools, or children to use your own panel. `useArtifactProvenance()` returns the selection and the program's sources: each component's queries with their calls and results, the formula in between and its filters. Style inspect mode with `[data-openui-hover]`, `[data-openui-selected]` and `.openui-artifact-inspecting`.

  In lang-core, a component written inside a statement gets an id, `componentId` (`lead.2`: the third component inside `lead`), and `dataSources` lists it. In react-lang, components may receive `bindSource`, which marks their root element (`bindSource()`) and a prop's element (`bindSource("value")`); `readSourceTarget(element)` finds the component and prop under a click, also for components that don't call `bindSource`. `useDataSources()` returns `DataSources`. `Renderer.DefaultContent` is what `Renderer` shows without children. In the dashboard library, `Kpi`, `Stat` and `Kpis` mark their value and comparison. `@openuidev/react-ui` now needs `@openuidev/react-lang` 1.2.0 or later, for these APIs: update both together (`pnpm add @openuidev/react-ui@^0.19 @openuidev/react-lang@^1.2`). `@openuidev/assistant-ui` accepts `@openuidev/react-ui` and `@openuidev/react-headless` 0.19.

- [#1544](https://github.com/thesysdev/openui/pull/1544) [`cebe02b`](https://github.com/thesysdev/openui/commit/cebe02b1c38eb7177a69d49fd7cf10a5f8a20b66) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Where a program's data comes from. `dataSources(parseResult)` in lang-core returns, for each component and each of its props, the queries it reads (chained queries included), the statements in between with their text, the `$variables` it uses and the components written in it. `useDataSources()` in react-lang adds each query's tool name and arguments, whether it is loading, and its result, and each `$variable`'s value, for a "where did this number come from" view. Other renderers can call `dataSources` and their query manager's `getCall(statementId)`.

  `QueryManager` has a new method, `getCall(statementId)`: the tool name and arguments a query was last evaluated with. It is optional, so code that implements `QueryManager` itself still type-checks.

  Printed expressions keep the parentheses that change their meaning, such as `"a " + ($c ? "x" : "y")`, `a - (b - c)` and `-(a + b)`.

### Patch Changes

- [#1691](https://github.com/thesysdev/openui/pull/1691) [`681d0aa`](https://github.com/thesysdev/openui/commit/681d0aae34b7412e24e117953453241ab4788c6f) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - `toJSONSchema()` now writes each `tagSchemaId`-named prop type once in `$defs` and refers to it with `$ref`, instead of repeating it in every prop. The schema is smaller and means the same; validation and prompts are unchanged. A name already used by a component, an action or a different schema falls back to writing the type out in place.

## 1.1.1

No changes in this release.

## 1.1.0

### Minor Changes

- [#1480](https://github.com/thesysdev/openui/pull/1480) [`eaac246`](https://github.com/thesysdev/openui/commit/eaac2468cb7248f69bcd2097c017a40ac5280868) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - A Query that reads another query's result waits for it and reruns when it changes (react-lang; other renderers call `queryManager.evaluateStatements`).

  - `QueryManager` implementations must add `evaluateStatements`.
  - Queries that read each other report the new `query-cycle` error and do not run.
  - A failed fetch is retried only by `@Run`, a refresh interval or `invalidate`, not on every evaluation.

- [#1480](https://github.com/thesysdev/openui/pull/1480) [`eaac246`](https://github.com/thesysdev/openui/commit/eaac2468cb7248f69bcd2097c017a40ac5280868) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - `@Round`, `@Abs`, `@Floor` and `@Ceil` apply to each element of a list. Upgrade clients before the server: a 1.0 client renders `@Round(list)` as 0.

- [#1480](https://github.com/thesysdev/openui/pull/1480) [`eaac246`](https://github.com/thesysdev/openui/commit/eaac2468cb7248f69bcd2097c017a40ac5280868) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Query and Mutation arguments can read other statements (`filters = {region: $region}` then `Query("sales", filters)`), and a `$state` read that way refetches on change.

- [#1480](https://github.com/thesysdev/openui/pull/1480) [`eaac246`](https://github.com/thesysdev/openui/commit/eaac2468cb7248f69bcd2097c017a40ac5280868) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - An expression state default (`$total = 1 + 2`) is evaluated once at parse time instead of storing the expression. Calls to library functions or actions give null.

### Patch Changes

- [#1480](https://github.com/thesysdev/openui/pull/1480) [`eaac246`](https://github.com/thesysdev/openui/commit/eaac2468cb7248f69bcd2097c017a40ac5280868) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Faster streaming: each statement is built once per parse, and react-lang skips elements whose props did not change. Treat parse results as immutable. A component that reads values outside its props, `$state`, queries or context no longer re-renders on every chunk.

- [#1480](https://github.com/thesysdev/openui/pull/1480) [`eaac246`](https://github.com/thesysdev/openui/commit/eaac2468cb7248f69bcd2097c017a40ac5280868) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Code fences are matched by line: inline ` ```openui``` ` mentions, code on the opener line, a stray closing fence and ` ```js ` helper blocks no longer lose the program. ` ```openui-js ` blocks are skipped.

- [#1480](https://github.com/thesysdev/openui/pull/1480) [`eaac246`](https://github.com/thesysdev/openui/commit/eaac2468cb7248f69bcd2097c017a40ac5280868) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - `isLoading` is true while a query waits for a loading query.

- [#1480](https://github.com/thesysdev/openui/pull/1480) [`eaac246`](https://github.com/thesysdev/openui/commit/eaac2468cb7248f69bcd2097c017a40ac5280868) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - `mergeStatements` keeps multi-line statements, such as ternaries, intact.

- [#1480](https://github.com/thesysdev/openui/pull/1480) [`eaac246`](https://github.com/thesysdev/openui/commit/eaac2468cb7248f69bcd2097c017a40ac5280868) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Inputs bound with `$note = $value` inside a ternary root stay editable and keep their values.

- [#1554](https://github.com/thesysdev/openui/pull/1554) [`70efb10`](https://github.com/thesysdev/openui/commit/70efb107a505351dd1bede0de8eab477fcf1a6df) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - A ` ``` ` line inside a multi-line string of an unfenced program no longer cuts the string.

## 1.0.2

### Patch Changes

- [#1499](https://github.com/thesysdev/openui/pull/1499) [`6fbaf91`](https://github.com/thesysdev/openui/commit/6fbaf91fb31fa3ad4008718540ca2fe24eb4d60c) Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - The CLI and lang-core now read and write the shared `~/.config/openui/telemetry.json` through one module. The file is written atomically and only when something in it changed, so the two packages no longer overwrite each other's fields ([#1475](https://github.com/thesysdev/openui/pull/1475)).

## 1.0.1

### Patch Changes

- [#1394](https://github.com/thesysdev/openui/pull/1394) [`5186585`](https://github.com/thesysdev/openui/commit/51865854eb16e259089b736bf480b10b2e42b2ad) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Update the README for OpenUI Lang 1.0: working snippets and links to the new docs pages.

## 1.0.0

### Major Changes

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - OpenUI Lang 1.0.

  - Upgrade `@openuidev/lang-core` and `@openuidev/react-lang` together, and together with the server that generates the system prompt. A 1.0 prompt teaches bare action steps (`@ToAssistant("Hi")` without `Action([...])`), which a 0.x client does not run.
  - react-ui 0.18 requires react-lang 1.0 (peer `>=1.0.0 <2.0.0`); upgrade them together.
  - browser-bundle 0.2 bundles react-lang 1.0 and react-ui 0.18.
  - server 0.3 uses lang-core 1.0 for autofix (parser and system prompt); stay on server 0.2 with a 0.x client. Autofix ignores warnings and accepts a ternary entry, so a program that renders does not start a fix round.
  - vue-lang, svelte-lang and angular-lang stay on 0.4 (OpenUI Lang 0.x). Keep `@openuidev/lang-core` ^0.4 for the prompts they render.
  - A program whose `root` statement is written last shows nothing while it streams, until the `root` line arrives. Write `root` first, as the system prompt asks.
  - A cut-off output that never reached its `root` statement, or any statement calling the root component, now renders blank instead of a partial tree.

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Remove exports with no users: `isASTNode`, `isRuntimeExpr`, `CallNode`, `RuntimeExprNode`, `Statement`, `Token`, `BUILTINS`, `isBuiltin` and `toNumber`.

### Minor Changes

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Action slots are JSON Schema `$ref`s, like component slots. An action prop is `{"$ref": "#/$defs/ActionExpression"}`, and the library's `$defs` has `ActionExpression` with the same legacy object union as before. A slot can name specific steps with refs, for example `share: z.union([steps.ToAssistant.ref, steps.OpenUrl.ref]).optional()` (lang-core, re-exported by react-lang): the JSON gets `ToAssistant` and `OpenUrl` `$defs`, and the prompt signature prints `share?: @ToAssistant | @OpenUrl`. These refs only shape the prompt and the JSON for now; the runtime accepts any step in them. Action `$defs` are never components.

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Action steps are plans. Every step call now evaluates to a one-step plan (`{ steps: [step] }`), so a single step needs no wrapper: `Button("Ask", @ToAssistant("Tell me more"))`. Several steps still need `Action([...])`, for example `Button("Save", Action([@Set($saved, true), @ToAssistant("Saved")]))`; a plain list of steps stays a plain array. An invalid step evaluates to an empty plan (a no-op) instead of null, and `Action([...])` flattens nested plans. Legacy `{ type, params }` action configs are unchanged.

  New `action()` helper (lang-core, re-exported by react-lang), like `reactive()`: it returns the action prop schema, already tagged `ActionExpression`, so libraries write `action: action().optional()` instead of calling `tagSchemaId(..., "ActionExpression")` themselves. react-ui's action props use it.

  Prompt change: for libraries with action props (`ActionExpression`), the system prompt teaches one step bare and several steps in `Action([...])`. The react-ui prompt examples, including the chat library examples, use step calls instead of legacy objects.

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Add custom actions: `defineAction({ name, description, params })` plus `createLibrary({ actions })`. Programs use them like the built-in steps, alone or in `Action([...])`, for example `Button("Copy", @CopyToClipboard(order.id))`, with positional arguments in `params` key order. On click the step reaches the host `onAction` as `{ type: name, params }` (schema defaults applied), in order with the other steps, and the event is typed from the library so `params` narrows by `type`. Args are validated like library function args, and a step with invalid args is a no-op. Only a real call produces a custom step: a plan read from data (an object literal, `$state`, an `@Each` item) loses its custom steps, and a legacy action object whose type names a custom action is ignored. `library.toJSONSchema()` lists actions under `actions`, the prompt lists them with the built-in action steps, and `toSpec()` includes them. The React `Renderer` and the server autofix parser pick them up automatically, and the react-ui `Button` validates its form before a custom action.

  Types: the exported `ActionStep` union adds `{ type: "custom_action"; name; params }`, so a `switch` over `ActionStep` types needs a case for it.

  In react-ui, `AgentInterface` takes `onAction`, which receives the actions the chat does not handle itself, such as custom actions.

  The built-in steps (`@Run`, `@ToAssistant`, `@OpenUrl`, `@Set`, `@Reset`) are now defined like custom actions and live in the same call registry, so their prompt lines are generated too (for example `@OpenUrl(url: string)`). `ACTION_NAMES` is removed.

  A defined action has a `.ref` for slots that take only some actions, for example `share: z.union([copy.ref, steps.OpenUrl.ref]).optional()`: the prompt signature prints `share?: @CopyToClipboard | @OpenUrl`, and the JSON gets a `CopyToClipboard` `$defs` entry `{ type: "CopyToClipboard", params }`.

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - OpenUI Lang 1.0 entry rule: the entry is the `root` statement, else the first statement that calls the library root component, wherever it is (`no-root` with `severity: "warning"`), else a `no-root` error. With no entry, statements are not also reported as orphaned. `root = $t ? A : B` is a valid entry, exposed as `ParseResult.rootExpression` and evaluated with the new `evaluateRoot()`. An `@Name(...)` call that is not a built-in or action step reports `unknown-function` and evaluates to null; its statement is kept.
  React: renders ternary entries and reports `no-root` instead of `parse-failed` when statements parsed but no entry rendered.
  `ValidationErrorCode` adds `no-root` and `unknown-function`. `ValidationError` and `OpenUIError` gain an optional `severity: "warning"`; react-lang passes it through to `onError`.

  Breaking:

  - A program without `root` in which no statement calls the library root component no longer renders its first component statement.
  - `@Name(...)` for a non-built-in, including `@Card(...)`, now evaluates to null with `unknown-function` instead of acting as a component call.

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Add `parseMessage` and `buildMessage` for the OpenUI message protocol (`]]>openui:content`, `context`, `end` marker lines). The react-lang `Renderer` now accepts a stored message as `response` and renders its content.

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Add `library.extend()`, which derives a new library from an existing one (the base stays untouched): `lib.extend({ components: { add: [ProductCard], remove: ["Image"] }, functions: { add: [percent] }, actions: { add: [copy] } })`. Components support `add` (to the library only, or into content slots with `{ component, slots: ["Card"] }` or `"Card.children"`), `override` (every parent points at the replacement) and `remove` (dropped from every parent union and from `componentGroups`; removing the root or a slot's only type throws, and a removed name still in prompt notes, examples or rules warns once). Added functions and actions work like those passed to `createLibrary`. The result has no public `id`. Adding a name that already exists throws. The typed `onAction` event includes added actions and keeps the built-in events. Create derived libraries once at module scope, since parsers memoize by library identity. In development, react-lang registers each derived library with devtools under its own key.

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Add library functions: `defineFunction({ name, description, params, returns, fn })` plus `createLibrary({ functions })`, for example `@Percent(done, total)`. Programs call them with positional arguments in `params` key order, and `fn` receives one object with schema defaults applied. `library.toJSONSchema()` lists them under `functions` (params and returns as JSON Schema) and `toSpec()` describes them like components, so every parser built from the schema, including the server autofix, accepts them. Args go through the component prop pipeline: the parser maps them by name and validates literals (`type-mismatch`, `missing-required`, `excess-args`; an invalid optional arg is dropped so its default applies), the runtime validates dynamic args and return values. An invalid call or a throwing `fn` evaluates to null with a `runtime-error`. Calls run on every streamed chunk like built-ins; the Renderer reports their errors once streaming ends. The prompt lists them with the built-in functions, and the new `builtinFunctions` prompt option lists the built-ins without `toolCalls` or `bindings`; prompt options never change what parses or runs.

  Built-ins are now defined with `defineFunction` too, so their prompt lines are generated (for example `@Sum(numbers: number[]) → number`). `BUILTINS`, `BUILTIN_NAMES`, `LAZY_BUILTINS`, `isBuiltin` and the `BuiltinDef` type are removed.

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - `@ToAssistant(message, context)` passes its context through unchanged as any value (object, array, number, string, including falsy ones). The `continue_conversation` step's `context` is now typed `unknown`, and react-lang forwards it in `params.context` whenever it is set. The react-ui chat adds it as the third element of the chat context, and card blocks append their item context to it as text, as before. The system prompt documents the context argument.

### Patch Changes

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - `parseMessage` reads a content line that starts mid-line as a new content section, so a regenerated response wins over the cut-off one, also while streaming. react-lang and react-ui drop their own copies of this step, and a Cloud response keeps the second attempt's scripts.

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - OpenUI 1.0 review fixes:

  - lang-core: the built-in functions prompt no longer uses react-ui's `Col` in its `@Each` example, and names Query only when tool calls are on.
  - lang-core: `JSONSchemaDef` adds `type` and `anyOf`, so the CLI's spec for a library that uses `action()` passes to `generateSystemPrompt` without a cast.
  - react-ui: the chat prompt's button rules name `@ToAssistant` and `@OpenUrl`.
  - react-ui, a2ui, assistant-ui, devtools, react-email: the `@openuidev/react-lang` peer window now covers the version this release publishes.

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - A `$state` value that streams in no longer sticks at its half-written value: an untouched default is replaced when the full declaration arrives, a partly typed `$name` no longer becomes state, and setting up declared defaults no longer fires `onStateUpdate`. User edits are kept. `StreamParser.push`, `set` and `getResult` take a `complete` flag: pass `true` once the stream has ended, or a `$name` that is the last token is not declared.

## 0.4.1

No changes in this release.

## 0.4.0

No changes in this release.

## 0.3.2

### Patch Changes

- [#1287](https://github.com/thesysdev/openui/pull/1287) [`7c8f5e9`](https://github.com/thesysdev/openui/commit/7c8f5e9ae2e914063f7b47fc131fd46a7e178985) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Report data (an object, array, string, number or boolean) in a slot that only takes components as a `type-mismatch` and prune it, instead of passing it through to render as a blank component or stray text. Slots whose schema also allows data are unchanged.

## 0.3.1

### Patch Changes

- [#1140](https://github.com/thesysdev/openui/pull/1140) [`55df79c`](https://github.com/thesysdev/openui/commit/55df79c2ff645b4c24b03be9c798f57cdf36dd99) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Fix streaming parsing so the latest definition of a repeated statement ID renders progressively as it arrives, matching how new statements stream. Completed programs use the last definition, matching the non-streaming parser.

## 0.3.0

### Minor Changes

- [#1069](https://github.com/thesysdev/openui/pull/1069) [`f8d9b92`](https://github.com/thesysdev/openui/commit/f8d9b92ff11d7aa0789d9c57e0a2d78cce817503) Thanks [@abhithesys](https://github.com/abhithesys)! - Adopt automated release management via changesets. The lang-family packages
  (`lang-core`, `react-lang`, `svelte-lang`, `vue-lang`) now version together as
  a fixed group; this release unifies them on a single version line.

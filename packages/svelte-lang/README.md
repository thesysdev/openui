# @openuidev/svelte-lang

Svelte 5 bindings for OpenUI Lang. Define model-renderable Svelte components, generate prompts from those definitions, and render streamed OpenUI Lang in a Svelte app.

[![npm version](https://img.shields.io/npm/v/@openuidev/svelte-lang)](https://www.npmjs.com/package/@openuidev/svelte-lang)
[![monthly downloads](https://img.shields.io/npm/dm/@openuidev/svelte-lang)](https://www.npmjs.com/package/@openuidev/svelte-lang)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://github.com/thesysdev/openui/blob/main/LICENSE)

**Links:** [OpenUI Lang docs](https://openui.com/docs/openui-lang) | [GitHub repo](https://github.com/thesysdev/openui)

## Install

```bash
npm install @openuidev/svelte-lang @openuidev/lang-core zod
# or
pnpm add @openuidev/svelte-lang @openuidev/lang-core zod
```

**Peer dependencies:** `svelte ^5.50.3` (the lowest version the test suite passes on), `zod ^4.0.8`

This package is a thin Svelte layer over the `@openuidev/lang-core` 1.3 runtime (`@openuidev/lang-core/runtime`): parsing, `$state`, queries and mutations, action plans and structured errors all run in lang-core. svelte-lang supplies the views (components, slots, the element error boundary) and wires one renderer runtime per `Renderer` into Svelte's reactivity.

## Query failures

Without slot children, `Renderer` keeps query defaults or cached results visible while loading and after failures. A spinner is shown while queries load, and `onError` receives structured errors. Provide `queryLoader` to customize the indicator, or slot children for custom layouts. No error/retry view is shown by default.

Compose the slots to customize loading and failure views:

```svelte
<script lang="ts">
  import {
    RendererContent,
    RendererQueryError,
    RendererQueryLoading,
    RendererRetry,
    RendererRoot,
    type OpenUIError,
  } from "@openuidev/svelte-lang";
  import { library } from "./library";

  let { response, isStreaming }: { response: string | null; isStreaming: boolean } = $props();

  // Tools for Query() and Mutation(): a map of async functions, or an MCP client
  const toolProvider = {
    list_tickets: async (args: Record<string, unknown>) =>
      (await fetch(`/api/tickets?status=${args.status}`)).json(),
  };

  function onError(errors: OpenUIError[]) {
    // Send fixable errors back to the model; retry data-source failures instead
    console.warn(errors);
  }
</script>

<RendererRoot {response} {library} {isStreaming} {toolProvider} {onError}>
  <div style="position: relative">
    <RendererContent />
    <RendererQueryLoading>Loading data…</RendererQueryLoading>
    <RendererQueryError>
      <div role="alert">
        <p>We couldn't load your data. Please try again.</p>
        <RendererRetry>Try again</RendererRetry>
      </div>
    </RendererQueryError>
  </div>
</RendererRoot>
```

`RendererRoot` owns one runtime and renders only its children. Slots can sit inside wrappers under that root. `RendererContent` keeps generated components mounted while queries load or fail; failed results remain hidden until recovery. Omitting a slot omits its presentation. Plain `Renderer` supplies content and a loading indicator without hiding results on failure.

`RendererQueryLoading` shows its children while queries await generation or fetch data, unless failures are being displayed. Omit children to use `queryLoader`, falling back to the default spinner. Position custom overlays within your own relative container. `RendererQueryError` shows its children on failure and renders nothing without children. Add `RendererRetry` explicitly if you want a retry button: it disables itself during loading and when no queries have failed, accepts standard button props, and its click handler can prevent the retry with `event.preventDefault()`.

Call `getRendererQuery()` in a component under the root to read `{ isLoading, errors, retry, isRetrying }` (live getters) in your own markup. Generation progress remains available through `getIsStreaming()`. Do not create another root for each slot.

`Renderer` accepts slot children to replace its default content composition.

## Overview

`@openuidev/svelte-lang` brings the OpenUI Lang runtime to Svelte:

1. **Define Svelte components** that a model is allowed to call, with Zod schemas for props.
2. **Generate prompts** from the component library.
3. **Render streamed output** with `<Renderer>` as OpenUI Lang arrives.

## Quick Start

One app, split into files at the `<!-- @file name -->` lines: three components whose props come from their Zod schemas, a library built once at module scope, and a view that renders a streamed response and shows its errors.

```svelte openui-quickstart
<!-- @file Stack.svelte -->
<script module lang="ts">
  import { z } from "zod/v4";
  export const schema = z.object({ children: z.array(z.unknown()) });
</script>
<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";
  let { props, renderNode }: ComponentRenderProps<z.infer<typeof schema>> = $props();
</script>
<div class="qs-stack">{@render renderNode(props.children)}</div>

<!-- @file TextContent.svelte -->
<script module lang="ts">
  import { z } from "zod/v4";
  export const schema = z.object({ text: z.string(), size: z.enum(["default", "large-heavy"]).optional() });
</script>
<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";
  let { props }: ComponentRenderProps<z.infer<typeof schema>> = $props();
</script>
{#if props.size === "large-heavy"}<h2>{props.text}</h2>{:else}<p>{props.text}</p>{/if}

<!-- @file Button.svelte -->
<script module lang="ts">
  import { z } from "zod/v4";
  import { action } from "@openuidev/svelte-lang";
  export const schema = z.object({
    label: z.string(),
    action: action().optional(),
    variant: z.enum(["primary", "secondary"]).optional(),
  });
</script>
<script lang="ts">
  import { getIsStreaming, getTriggerAction, type ComponentRenderProps } from "@openuidev/svelte-lang";
  let { props }: ComponentRenderProps<z.infer<typeof schema>> = $props();
  const trigger = getTriggerAction();
  const isStreaming = getIsStreaming();
</script>
<button disabled={isStreaming()} onclick={() => trigger(props.label, undefined, props.action)}>{props.label}</button>

<!-- @file library.ts -->
import { createLibrary, defineComponent } from "@openuidev/svelte-lang";
import Stack, { schema as stack } from "./Stack.svelte";
import TextContent, { schema as text } from "./TextContent.svelte";
import Button, { schema as button } from "./Button.svelte";

/** Built once at module scope: every message shares the library and its cached schema. */
export const library = createLibrary({
  root: "Stack",
  components: [
    defineComponent({ name: "Stack", description: "Vertical stack of children", props: stack, component: Stack }),
    defineComponent({ name: "TextContent", description: "A paragraph of text", props: text, component: TextContent }),
    defineComponent({ name: "Button", description: "A button that runs its action", props: button, component: Button }),
  ],
});

<!-- @file QuickStartView.svelte -->
<script lang="ts">
  import { Renderer, type ActionEvent, type OpenUIError, type RendererProps } from "@openuidev/svelte-lang";
  import { library } from "./library";
  let { source, isStreaming, toolProvider, onAction, initialState, onStateUpdate }: {
    source: string;
    isStreaming: boolean;
    toolProvider: RendererProps["toolProvider"];
    onAction: (event: ActionEvent) => void;
    initialState?: Record<string, unknown>;
    onStateUpdate?: (state: Record<string, unknown>) => void;
  } = $props();
  let errors: OpenUIError[] = $state.raw([]);
</script>
<Renderer response={source} {isStreaming} {library} {toolProvider} {initialState} {onAction} {onStateUpdate}
  onError={(next) => (errors = next)} />
{#if errors.length}
  <ul data-testid="errors">{#each errors as e}<li>{e.message}{e.hint ? ` (${e.hint})` : ""}</li>{/each}</ul>
{/if}
```

`defineComponent` checks the component against its schema: a component whose props do not match `z.infer<typeof schema>` does not compile. Generate the system prompt from the same library:

```ts
const systemPrompt = library.prompt({ preamble: "You are a helpful assistant." });
```

## API Reference

### Component Definition

| Export                                       | Description                                                                                |
| :------------------------------------------- | :----------------------------------------------------------------------------------------- |
| `defineComponent(config)`                    | Define a single component with a name, Zod props schema, description, and Svelte component |
| `createLibrary(definition)`                  | Create a library from an array of defined components (`library.extend()` derives one)      |
| `reactive(schema)`                           | Mark a prop as bindable to a `$variable` (read it with `createStateField`)                 |
| `action()`, `defineAction`, `defineFunction` | Action props, custom actions and library functions (from lang-core)                        |

Library functions must be pure: a renderer may call them more than once per update (react-lang does too).

### Rendering

| Export                                                                                                                     | Description                                                                                      |
| :------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------- |
| `Renderer`                                                                                                                 | Svelte component that parses and renders OpenUI Lang output                                      |
| `RendererRoot`, `RendererContent`, `RendererDefaultContent`, `RendererQueryLoading`, `RendererQueryError`, `RendererRetry` | Slots to compose around one runtime (`Renderer` is `RendererRoot` with `RendererDefaultContent`) |
| `getRendererQuery()`                                                                                                       | Query loading, errors and `retry()` of the nearest Renderer root                                 |

**`RendererProps`:**

| Prop            | Type                                       | Description                                                                  |
| :-------------- | :----------------------------------------- | :--------------------------------------------------------------------------- |
| `response`      | `string \| null`                           | Raw OpenUI Lang text from the model                                          |
| `library`       | `Library`                                  | Component library from `createLibrary()`                                     |
| `isStreaming`   | `boolean`                                  | Whether the model is still streaming (disables form interactions)            |
| `onAction`      | `(event: LibraryActionEvent<L>) => void`   | Callback when a component triggers an action; typed by the library's actions |
| `onStateUpdate` | `(state: Record<string, unknown>) => void` | Called whenever the state store changes (not for declared defaults)          |
| `initialState`  | `Record<string, any>`                      | State to hydrate: `$`-keys are bindings, other keys are form state           |
| `onParseResult` | `(result: ParseResult \| null) => void`    | Callback when the parse result changes                                       |
| `toolProvider`  | function map \| MCP client                 | Runs `Query()` and `Mutation()` tools                                        |
| `onError`       | `(errors: OpenUIError[]) => void`          | Structured errors; `[]` when resolved. Without it: one `console.error`       |
| `queryLoader`   | `Snippet`                                  | Loading indicator while queries fetch (default: a spinner)                   |
| `children`      | `Snippet`                                  | Slot composition instead of the default content                              |

### Children Rendering

Svelte components receive `renderNode` as a **snippet prop** (not via context). Use it to render child element nodes:

```svelte
<script lang="ts">
  import type { Snippet } from "svelte";

  let { props, renderNode }: { props: { children?: unknown }; renderNode: Snippet<[unknown]> } = $props();
</script>

<div>
  {#if props.children}
    {@render renderNode(props.children)}
  {/if}
</div>
```

### Stateful Components

A component that holds a value reads and writes it through `createStateField`, never local
state: bound to a `$variable` when the program passes one, else stored as a form field (in
the enclosing `Form`, if any). Keep the schema in a plain `.ts` module, so the component can
type its props with `z.infer` and the library can import both without a cycle.

```ts
// rating.schema.ts
import { action, reactive } from "@openuidev/svelte-lang";
import { z } from "zod/v4";

export const RatingSchema = z.object({
  name: z.string(),
  // Bindable: Rating("score", $score) reads and writes $score
  value: reactive(z.number().optional()),
  // Runs on submit: Rating("score", $score, @ToAssistant("Rated"))
  action: action().optional(),
});
export type RatingProps = z.infer<typeof RatingSchema>;
```

```svelte
<!-- Rating.svelte -->
<script lang="ts">
  import {
    createStateField,
    getFormName,
    getIsStreaming,
    getTriggerAction,
    type ComponentRenderProps,
  } from "@openuidev/svelte-lang";
  import type { RatingProps } from "./rating.schema";

  let { props }: ComponentRenderProps<RatingProps> = $props();

  // Getters, so the field follows props that stream in or change
  const field = createStateField(() => props.name, () => props.value);
  const formName = getFormName(); // a getter: undefined outside a Form
  const isStreaming = getIsStreaming();
  const triggerAction = getTriggerAction();
</script>

{#each [1, 2, 3, 4, 5] as star}
  <button disabled={isStreaming()} aria-pressed={field.value === star} onclick={() => field.setValue(star)}>
    {star}
  </button>
{/each}
<button
  disabled={isStreaming()}
  onclick={() => triggerAction("Submit rating", formName(), props.action)}
>
  Submit
</button>
```

```ts
// library.ts
import { createLibrary, defineComponent } from "@openuidev/svelte-lang";
import Rating from "./Rating.svelte";
import { RatingSchema } from "./rating.schema";

const RatingComponent = defineComponent({
  name: "Rating",
  props: RatingSchema,
  description: "1-5 star rating; value binds a $number",
  component: Rating,
});
```

`action()` types the prop by its legacy object shapes; at runtime it holds the evaluated
action plan. `triggerAction` accepts both, so no cast is needed.

Inside a `Form`, the submitted event's `formState` holds `{ [formName]: { score: { value: 4 } } }`
for an unbound Rating; a bound one writes `$score` instead.

Assigning `field.value` calls `field.setValue`, so an input binds to it directly:

```svelte
<input name={props.name} bind:value={field.value} />
```

### Parser (Server-Side)

| Export                          | Description                                            |
| :------------------------------ | :----------------------------------------------------- |
| `createParser(schema)`          | Create a one-shot parser for complete OpenUI Lang text |
| `createStreamingParser(schema)` | Create an incremental parser for streaming input       |

The streaming parser exposes two methods:

| Method        | Description                                           |
| :------------ | :---------------------------------------------------- |
| `push(chunk)` | Feed the next chunk; returns the latest `ParseResult` |
| `getResult()` | Get the latest result without consuming new data      |

After the stream ends, check `meta.unresolved` for any identifiers that were referenced but never defined. During streaming these are expected (forward refs) and are not treated as errors.

#### Errors

The Renderer's `onError` receives `OpenUIError[]`, structured for an automated correction loop (send them to the model so it can patch the program). `ParseResult.meta.errors` holds the parser's own validation errors.

| Field         | Meaning                                                          |
| :------------ | :--------------------------------------------------------------- |
| `source`      | `"parser"`, `"runtime"`, `"query"` or `"mutation"`               |
| `code`        | Machine-readable code (below)                                    |
| `message`     | Human/LLM-readable description                                   |
| `statementId` | The statement to patch (e.g. `"header"`)                         |
| `component`   | Component type name                                              |
| `path`        | Prop path, e.g. `/title`                                         |
| `toolName`    | Tool of a query or mutation error                                |
| `hint`        | Actionable fix context (available components, correct signature) |
| `severity`    | `"warning"` when the program still renders; absent means error   |

| Source           | Codes                                                                                                                                                                                        |
| :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| parser           | `missing-required`, `null-required`, `unknown-component`, `inline-reserved`, `excess-args`, `type-mismatch`, `unknown-function`, `query-cycle`, `no-root`, `parse-exception`, `parse-failed` |
| runtime          | `runtime-error` (prop evaluation), `render-error` (a component threw while rendering), `no-root` (root does not evaluate to a component)                                                     |
| query / mutation | `tool-not-found`, `tool-error`, `mcp-error`                                                                                                                                                  |

`onError` is called with `[]` while a new response streams (once errors were reported) and with the full list whenever it changes after streaming. An element that throws keeps showing its last good render and stays in the list until it renders again or unmounts. Without `onError`, errors are logged once with `console.error`. The parser stays permissive and renders what it can:

```ts
const result = parser.parse(output);
const critical = result.meta.errors.filter((e) => e.code === "unknown-component");
```

### Context Getters

Use these inside component renderers to interact with the rendering context:

| Function                        | Returns                     | Description                                                                                                                                             |
| :------------------------------ | :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `getOpenUIContext()`            | `OpenUIContextValue`        | Access the full context object (library, streaming state, field accessors)                                                                              |
| `getIsStreaming()`              | `() => boolean`             | Returns a getter for the streaming state. Call it reactively: `isStreaming()`                                                                           |
| `getTriggerAction()`            | `Function`                  | Trigger an action event                                                                                                                                 |
| `getGetFieldValue()`            | `Function`                  | Get a form field's current value                                                                                                                        |
| `getSetFieldValue()`            | `Function`                  | Set a form field's value                                                                                                                                |
| `getIsQueryLoading()`           | `() => boolean`             | Returns a getter for whether any Query is fetching                                                                                                      |
| `getFormName()`                 | `() => string \| undefined` | Returns a getter for the current form's name (changed in 1.x: was the string)                                                                           |
| `setFormNameContext(name)`      | `void`                      | Give children a form name: a getter (`() => props.name`) or a fixed string                                                                              |
| `createStateField(name, value)` | `StateField`                | A field bound to a `$variable` or stored as a form field. Takes getters: `createStateField(() => props.name, () => props.value)`; `field.value` is live, and assigning it calls `setValue` (`bind:value={field.value}`) |
| `useSetDefaultValue(opts)`      | `void`                      | Set a field's default value once streaming completes                                                                                                    |

### Form Validation

| Export                       | Description                                           |
| :--------------------------- | :---------------------------------------------------- |
| `getFormValidation()`        | Access form validation state                          |
| `createFormValidation()`     | Create a form validation context                      |
| `setFormValidationContext()` | Provide validation context to child components        |
| `validate(value, rules)`     | Run validation rules against a value                  |
| `builtInValidators`          | Built-in validators (required, email, min, max, etc.) |
| `parseRules(rules)`          | Parse a rules config object into `ParsedRule[]`       |

### Types

```ts
import type {
  // Component definition
  Library,
  LibraryDefinition,
  DefinedComponent,
  ComponentRenderer,
  ComponentRenderProps,
  ComponentGroup,
  SubComponentOf,
  PromptOptions,

  // Rendering
  RendererProps,
  OpenUIContextValue,
  FormNameArg, // a form name or a getter for it, as getFieldValue/setFieldValue/triggerAction take it

  // Parser & core
  ActionEvent,
  ElementNode,
  ParseResult,

  // Validation
  FormValidationContextValue,
  ParsedRule,
  ValidatorFn,
} from "@openuidev/svelte-lang";
```

## JSON Schema Output

Libraries can also produce a JSON Schema representation of their components:

```ts
const schema = library.toJSONSchema();
// schema.$defs["Card"]     → { properties: {...}, required: [...] }
// schema.$defs["Greeting"] → { properties: {...}, required: [...] }
```

## Differences from React

| Concern            | `react-lang`                                     | `svelte-lang`                                                                                                      |
| :----------------- | :----------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- |
| Children rendering | `renderNode` function prop returning `ReactNode` | `renderNode` **snippet** (`Snippet<[unknown]>`)                                                                    |
| Context access     | Hooks (`useIsStreaming()`, etc.)                 | Getters (`getIsStreaming()`, etc.)                                                                                 |
| Error boundaries   | Class-based, preserves last valid render         | `svelte:boundary`, preserves last valid render, retries when the element, streaming, store or query results change |
| Slots              | `Renderer.Root`, `Renderer.Content`, ...         | Named exports `RendererRoot`, `RendererContent`, ...                                                               |
| Store updates      | Re-render every node                             | Re-run only what reads the changed value                                                                           |
| Runtime timing     | Hook slots (`useMemo`/`useEffect`)               | One keyed `commit` per render (`$effect`); `render` in `$derived`                                                  |
| Reactivity         | Hooks re-run on every render                     | Runes (`$state`, `$derived`, `$effect`)                                                                            |
| A new `library`    | Kept state; schema and parser re-derived         | A new message: state resets and queries run again                                                                  |

## Migration from 0.4

- The runtime moved into `@openuidev/lang-core/runtime` (1.3). The package depends on `@openuidev/lang-core ~1.3.0`; the public svelte-lang API keeps its names.
- If your app depends on `@openuidev/lang-core` directly, upgrade it to 1.3 alongside svelte-lang, so the app does not end up with two copies of lang-core.
- `ToolProviderInput` is exported (the type of `toolProvider`).
- `ActionConfig` and `LibraryJSONSchema` are no longer exported, as in react-lang: `import type { ActionConfig } from "@openuidev/lang-core/runtime"` and `import type { LibraryJSONSchema } from "@openuidev/lang-core"`.
- Validators (`validate`, `parseRules`, `parseStructuredRules`, `builtInValidators`) are re-exported from the package index only.
- `createFormValidation()` runs lang-core's field validator.
- `OpenUIContextValue` adds `isQueryLoading`, `store`, `storeSnapshot`, `querySnapshot`, `evaluationContext`, `getParseResult` and `queryManager`, and `FormValidationContextValue` adds `getFieldError`. Code that reads them needs no change; code that builds its own object for `setOpenUIContext()` or `setFormValidationContext()` must add the new fields (or use the values `<Renderer>` and `createFormValidation()` provide).
- `triggerAction` (context and `getTriggerAction()`) returns `void | Promise<void>` (0.4: `void`) and accepts an action plan, a legacy `{ type, params }` or nothing.
- `getFormName()` returns a getter (`formName()` reads the current name). 0.4 code that passes its result on as the form name (`setFieldValue(formName, ...)`, `getFieldValue(formName, ...)`, `triggerAction(..., formName)`, `useSetDefaultValue({ formName })`) keeps working and type-checks: these accept a `FormNameArg` (the name or a getter for it) and read the getter. Code that uses the result as a string must call it: a getter is always truthy, so `{#if formName}` is now true outside a Form too (write `{#if formName()}`), and `` `${formName}` `` prints the function.
- `Renderer` without children renders the root inside two wrapper `div`s, the same markup as react-lang: a `position: relative` wrapper (with `aria-busy` while queries load) that anchors the loading indicator, and a `div` that dims the content while queries load. 0.4 rendered the root component directly. A root that relied on being the direct child of your flex or grid container, or on `height: 100%` of it, may lay out differently. For full control, compose the slots yourself: in `<RendererRoot ...><RendererContent /></RendererRoot>` the root sits in a single `div` that takes your attributes (for example `class="h-full"` or `style="display: contents"`), and you place `RendererQueryLoading` where you want the indicator (see [Query failures](#query-failures)).
- `onStateUpdate` fires as in react-lang: on every store write, including `setFieldValue(..., shouldTriggerSaveCallback = false)` and a default applied when streaming ends, and once more for `shouldTriggerSaveCallback = true`. 0.4 held back writes made with `false`.
- A stored message without a `root =` statement renders the first statement that calls the library's root component and reports a `no-root` warning, as in react-lang.
- A new `initialState` adds or overwrites state, as in react-lang; it no longer clears the forms it does not list. To show another message with a clean form state, give each message its own `<Renderer>` (for example inside a keyed `{#each}` or `{#key}` block).
- The peer range is `svelte ^5.50.3` (0.4: `>=5.0.0`): the element error boundary needs the `failed` snippet timing of 5.20.4 and later, and catches an error a component throws in an `$effect` (keeping the last valid render) only from 5.50.3, which propagates `$effect` errors to `<svelte:boundary>` (sveltejs/svelte#17684); before it the error escapes the boundary.
- **zod 4.0.8 or later.** `library.extend` with a component placed in a slot or overriding a component calls a zod helper added in 4.0.8 (it throws "mergeDefs is not a function" on zod 3.25 and 4.0.0–4.0.7), so the zod peer range is `^4.0.8` (0.4: `^3.25.0 || ^4.0.0`).

## Known differences

- Server rendering: Svelte runs `<svelte:boundary>` on the server only from 5.53, and only when `render()` from `svelte/server` gets a `transformError` option. Without it, a component that throws while server rendering fails the whole `render()` call. Pass `transformError` to drop the failed element and render the rest, or render the message on the client only.
- No provenance (`readSourceTarget`, `bindSource`), `useDataSources`, `WithPreviewRenderer` / `useRendererPreview` or observability publishing (`publishObservability`): these react-lang APIs have no Svelte counterpart yet.

## Correction loop

See [Reliability](https://www.openui.com/docs/openui-lang/reliability) for how to send `onError`'s errors back to the model.

## Documentation

- [OpenUI Lang guide](https://openui.com/docs/openui-lang)
- [Language specification 1.0](https://openui.com/docs/openui-lang/specification)
- [Source on GitHub](https://github.com/thesysdev/openui/tree/main/packages/svelte-lang)

## License

[MIT](https://github.com/thesysdev/openui/blob/main/LICENSE)

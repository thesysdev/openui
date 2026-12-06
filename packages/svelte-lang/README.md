# @openuidev/svelte-lang

Svelte 5 bindings for OpenUI Lang. Define model-renderable Svelte components, generate prompts from those definitions, and render streamed OpenUI Lang in a Svelte app.

[![npm version](https://img.shields.io/npm/v/@openuidev/svelte-lang)](https://www.npmjs.com/package/@openuidev/svelte-lang)
[![monthly downloads](https://img.shields.io/npm/dm/@openuidev/svelte-lang)](https://www.npmjs.com/package/@openuidev/svelte-lang)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://github.com/thesysdev/openui/blob/main/LICENSE)

**Links:** [OpenUI Lang docs](https://openui.com/docs/openui-lang) | [GitHub repo](https://github.com/thesysdev/openui)

## Install

```bash
npm install @openuidev/svelte-lang zod
# or
pnpm add @openuidev/svelte-lang zod
```

**Peer dependencies:** `svelte ^5.50.3` (the lowest version the test suite passes on), `zod ^3.25.0 || ^4.0.0`

This package is a thin Svelte layer over the `@openuidev/lang-core` 1.3 runtime (`@openuidev/lang-core/runtime`): parsing, `$state`, queries and mutations, action plans and structured errors all run in lang-core. svelte-lang supplies the views (components, slots, the element error boundary) and wires one renderer runtime per `Renderer` into Svelte's reactivity.

## Overview

`@openuidev/svelte-lang` brings the OpenUI Lang runtime to Svelte:

1. **Define Svelte components** that a model is allowed to call, with Zod schemas for props.
2. **Generate prompts** from the component library.
3. **Render streamed output** with `<Renderer>` as OpenUI Lang arrives.

## Quick Start

One app, split into files at the `<!-- @file name -->` lines: three components whose props come from their Zod schemas, a library built once at module scope, and a view that renders a streamed response.

```svelte openui-quickstart
<!-- @file Stack.svelte -->
<script module lang="ts">
  import { z } from "zod/v4";
  export const schema = z.object({ children: z.array(z.unknown()) });
</script>
<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";
  let { props, renderNode }: ComponentRenderProps<typeof schema> = $props();
</script>
<div class="qs-stack">{@render renderNode(props.children)}</div>

<!-- @file TextContent.svelte -->
<script module lang="ts">
  import { z } from "zod/v4";
  export const schema = z.object({ text: z.string(), size: z.enum(["default", "large-heavy"]).optional() });
</script>
<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";
  let { props }: ComponentRenderProps<typeof schema> = $props();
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
  import { getFormName, getOpenUIContext, type ComponentRenderProps } from "@openuidev/svelte-lang";
  let { props }: ComponentRenderProps<typeof schema> = $props();
  const ui = getOpenUIContext();
  const formName = getFormName();
</script>
<button disabled={ui.isStreaming} onclick={() => ui.triggerAction(props.label, formName, props.action)}>{props.label}</button>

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

<!-- @file AssistantMessage.svelte -->
<script lang="ts">
  import { Renderer, type ActionEvent, type OpenUIError } from "@openuidev/svelte-lang";
  import { library } from "./library";
  let { response, isStreaming }: { response: string | null; isStreaming: boolean } = $props();
  // Send the action's message as the next user turn, and fixable errors back to the model
  const onAction = (event: ActionEvent) => console.log(event.humanFriendlyMessage, event.formState);
  const onError = (errors: OpenUIError[]) => console.warn(errors);
</script>
<Renderer {response} {isStreaming} {library} {onAction} {onError} />
```

`defineComponent` checks the component against its schema: a component whose props do not match the schema does not compile. Generate the system prompt from the same library:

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

#### Query failures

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

Call `getRendererQuery()` in a component under the root to read `{ isLoading, errors, retry, isRetrying }` (live getters) in your own markup. Generation progress remains available through `getOpenUIContext().isStreaming`. Do not create another root for each slot.

`Renderer` accepts slot children to replace its default content composition.

### Props at the top level

A component also gets the schema's fields as its own props, so it can take them straight from `$props()`, with defaults. Type it `ComponentProps<typeof schema>`; `props` is still passed, and both forms work in one library.

```svelte
<script module lang="ts">
  import { z } from "zod/v4";
  export const schema = z.object({ text: z.string(), tone: z.string().optional() });
</script>
<script lang="ts">
  import type { ComponentProps } from "@openuidev/svelte-lang";
  let { text, tone = "plain" }: ComponentProps<typeof schema> = $props();
</script>

<h1 data-tone={tone}>{text}</h1>
```

Destructure from `$props()` only: `const { text } = props` copies the value once and does not follow the stream. A field named `props`, `renderNode` or `statementId` is reachable through `props` only.

### Children Rendering

Svelte components receive `renderNode` as a **snippet prop** (not via context). Use it to render child element nodes:

```svelte
<script module lang="ts">
  import { z } from "zod/v4";
  export const schema = z.object({ children: z.array(z.unknown()).optional() });
</script>
<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";
  let { props, renderNode }: ComponentRenderProps<typeof schema> = $props();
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
the enclosing `Form`, if any). Bind `field.value` itself: a `$derived` copy or a destructured
`value` won't update.

```svelte
<!-- Rating.svelte -->
<script module lang="ts">
  import { action, reactive } from "@openuidev/svelte-lang";
  import { z } from "zod/v4";

  export const schema = z.object({
    name: z.string(),
    // Bindable: Rating("score", $score) reads and writes $score
    value: reactive(z.number().optional()),
    // Runs on submit: Rating("score", $score, @ToAssistant("Rated"))
    action: action().optional(),
  });
</script>
<script lang="ts">
  import {
    createStateField,
    getFormName,
    getOpenUIContext,
    type ComponentRenderProps,
  } from "@openuidev/svelte-lang";

  let { props }: ComponentRenderProps<typeof schema> = $props();

  // Getters, so the field follows props that stream in or change
  const field = createStateField(() => props.name, () => props.value);
  const ui = getOpenUIContext();
  const formName = getFormName();
</script>

{#each [1, 2, 3, 4, 5] as star}
  <button disabled={ui.isStreaming} aria-pressed={field.value === star} onclick={() => field.setValue(star)}>
    {star}
  </button>
{/each}
<button
  disabled={ui.isStreaming}
  onclick={() => ui.triggerAction("Submit rating", formName, props.action)}
>
  Submit
</button>
```

```ts
// library.ts
import { createLibrary, defineComponent } from "@openuidev/svelte-lang";
import Rating, { schema as RatingSchema } from "./Rating.svelte";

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

### Context

Inside a component, `const ui = getOpenUIContext()` gives one object whose fields are live: read them where you need them (`ui.isStreaming` in markup, `$derived` or `$effect`). Destructuring it (`const { isStreaming } = ui`) copies the values once and loses reactivity.

| Field                                                           | Description                                                             |
| :-------------------------------------------------------------- | :---------------------------------------------------------------------- |
| `ui.isStreaming`                                                | Whether the model is still streaming                                    |
| `ui.isQueryLoading`                                             | Whether any Query is fetching                                           |
| `ui.triggerAction(label, formName?, action?)`                   | Fire an action (an action plan, a legacy `{ type, params }` or nothing) |
| `ui.getFieldValue(formName, name)`                              | A form field's value                                                    |
| `ui.setFieldValue(formName, componentType, name, value, save?)` | Set a form field's value                                                |

Naming: `get*` reads context, `set*Context` provides it, `create*` returns a reactive object (`useSetDefaultValue` keeps its 0.4 name).

| Function                                                         | Description                                                                                                                                                                                                             |
| :--------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getOpenUIContext()`                                             | The context object above                                                                                                                                                                                                |
| `createStateField(name, value)`                                  | A field bound to a `$variable` or stored as a form field. Takes getters: `createStateField(() => props.name, () => props.value)`; `field.value` is live, and assigning it calls `setValue` (`bind:value={field.value}`) |
| `useSetDefaultValue(opts)`                                       | Set a field's default value once streaming completes                                                                                                                                                                    |
| `setFormNameContext(name)`                                       | Give children a form name: a getter (`() => props.name`) or a fixed string                                                                                                                                              |
| `getFormName()`                                                  | The enclosing Form's name when called, undefined outside a Form (as in 0.4)                                                                                                                                             |
| `getIsStreaming()`                                               | A getter for `ui.isStreaming` (as in 0.4): `isStreaming()`                                                                                                                                                              |
| `getTriggerAction()`, `getGetFieldValue()`, `getSetFieldValue()` | `ui.triggerAction`, `ui.getFieldValue`, `ui.setFieldValue` (as in 0.4)                                                                                                                                                  |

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
  LibraryJSONSchema,

  // Rendering
  RendererProps,
  ActionConfig, // the action argument of ui.triggerAction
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
| Context access     | Hooks (`useIsStreaming()`, etc.)                 | One live object: `getOpenUIContext()` (`ui.isStreaming`, etc.)                                                     |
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
- Validators (`validate`, `parseRules`, `parseStructuredRules`, `builtInValidators`) are re-exported from the package index only.
- `createFormValidation()` runs lang-core's field validator.
- `OpenUIContextValue` adds `isQueryLoading`, `store`, `storeSnapshot`, `querySnapshot`, `evaluationContext`, `getParseResult` and `queryManager`, and `FormValidationContextValue` adds `getFieldError`. Code that reads them needs no change; code that builds its own object for `setOpenUIContext()` or `setFormValidationContext()` must add the new fields (or use the values `<Renderer>` and `createFormValidation()` provide).
- `triggerAction` (context and `getTriggerAction()`) returns `void | Promise<void>` (0.4: `void`) and accepts an action plan, a legacy `{ type, params }` or nothing.
- `Renderer` without children wraps the root in two `div`s, as react-lang (0.4 rendered the root directly), so a root sized by your flex or grid container may lay out differently. `<RendererRoot ...><RendererContent /></RendererRoot>` puts it in one `div` that takes your attributes.
- `onStateUpdate` fires as in react-lang: on every store write, including `setFieldValue(..., shouldTriggerSaveCallback = false)` and a default applied when streaming ends, and once more for `shouldTriggerSaveCallback = true`. 0.4 held back writes made with `false`.
- A stored message without a `root =` statement renders the first statement that calls the library's root component and reports a `no-root` warning, as in react-lang.
- A new `initialState` adds or overwrites state, as in react-lang; it no longer clears the forms it does not list. To show another message with a clean form state, give each message its own `<Renderer>` (for example inside a keyed `{#each}` or `{#key}` block).
- The svelte peer range is `^5.50.3` (0.4: `>=5.0.0`), which the element error boundary needs.

## Known differences

- Server rendering: a component that throws fails `render()` unless it gets `transformError` (Svelte 5.53 or later).
- Server rendering: `$state` defaults and `initialState` are applied on the client (react-lang behaves the same).
- No provenance (`readSourceTarget`, `bindSource`), `useDataSources`, `WithPreviewRenderer` / `useRendererPreview` or observability publishing (`publishObservability`): these react-lang APIs have no Svelte counterpart yet.

## Correction loop

See [Reliability](https://www.openui.com/docs/openui-lang/reliability) for how to send `onError`'s errors back to the model.

## Documentation

- [OpenUI Lang guide](https://openui.com/docs/openui-lang)
- [Language specification 1.0](https://openui.com/docs/openui-lang/specification)
- [Source on GitHub](https://github.com/thesysdev/openui/tree/main/packages/svelte-lang)

## License

[MIT](https://github.com/thesysdev/openui/blob/main/LICENSE)

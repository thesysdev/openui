# @openuidev/vue-lang

Vue 3 bindings for OpenUI Lang. Define model-renderable Vue components, generate prompts from those definitions, and render streamed OpenUI Lang in a Vue app.

[![npm version](https://img.shields.io/npm/v/@openuidev/vue-lang)](https://www.npmjs.com/package/@openuidev/vue-lang)
[![monthly downloads](https://img.shields.io/npm/dm/@openuidev/vue-lang)](https://www.npmjs.com/package/@openuidev/vue-lang)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://github.com/thesysdev/openui/blob/main/LICENSE)

**Links:** [OpenUI Lang docs](https://openui.com/docs/openui-lang) | [GitHub repo](https://github.com/thesysdev/openui)

## Install

```bash
npm install @openuidev/vue-lang @openuidev/lang-core zod
# or
pnpm add @openuidev/vue-lang @openuidev/lang-core zod
```

**Peer dependencies:** `vue ^3.5.0`, `zod ^4.0.8`

This package runs on `@openuidev/lang-core` 1.3 (OpenUI Lang 1.0), at parity with `@openuidev/react-lang`: reactive `$state`, queries and mutations, action plans, custom actions and library functions. Parsing, state, queries, actions and error collection run in lang-core's renderer runtime (`@openuidev/lang-core/runtime`); this package is the Vue view layer over it.

## Overview

`@openuidev/vue-lang` brings the OpenUI Lang runtime to Vue:

1. **Define Vue components** that a model is allowed to call, with Zod schemas for props.
2. **Generate prompts** from the component library.
3. **Render streamed output** with `<Renderer>` as OpenUI Lang arrives.

## Quick Start

One SFC: three components, a library built once at module scope, and a view that renders a
message and lists its errors. `p.props` is typed from each schema; `p.renderNode` renders child
elements.

```vue openui-quickstart
<script lang="ts">
import { h } from "vue";
import { z } from "zod/v4";
import {
  action,
  createLibrary,
  defineComponent,
  useIsStreaming,
  useTriggerAction,
} from "@openuidev/vue-lang";

const Stack = defineComponent({
  name: "Stack",
  description: "Vertical stack of children",
  props: z.object({ children: z.array(z.unknown()) }),
  component: (p) => h("div", { class: "qs-stack" }, [p.renderNode(p.props.children)]),
});

const TextContent = defineComponent({
  name: "TextContent",
  description: "A paragraph of text",
  props: z.object({ text: z.string(), size: z.enum(["default", "large-heavy"]).optional() }),
  component: (p) => h(p.props.size === "large-heavy" ? "h2" : "p", p.props.text),
});

const Button = defineComponent({
  name: "Button",
  description: "A button that runs its action",
  props: z.object({
    label: z.string(),
    action: action().optional(),
    variant: z.enum(["primary", "secondary"]).optional(),
  }),
  component: (p) => {
    const trigger = useTriggerAction();
    const isStreaming = useIsStreaming();
    return h(
      "button",
      {
        disabled: isStreaming.value,
        onClick: () => trigger(p.props.label, undefined, p.props.action),
      },
      p.props.label,
    );
  },
});

/** Built once at module scope: every message shares the library and its cached schema. */
export const library = createLibrary({ root: "Stack", components: [Stack, TextContent, Button] });
</script>

<script setup lang="ts">
import { ref } from "vue";
import {
  Renderer,
  type ActionEvent,
  type OpenUIError,
  type RendererProps,
} from "@openuidev/vue-lang";

defineProps<{
  source: string;
  isStreaming: boolean;
  toolProvider: RendererProps["toolProvider"];
  onAction: (event: ActionEvent) => void;
  initialState?: Record<string, unknown>;
  onStateUpdate?: (state: Record<string, unknown>) => void;
}>();
const errors = ref<OpenUIError[]>([]);
const showErrors = (next: OpenUIError[]) => {
  errors.value = next;
};
</script>

<template>
  <Renderer
    :response="source"
    :is-streaming="isStreaming"
    :library="library"
    :tool-provider="toolProvider"
    :initial-state="initialState"
    :on-action="onAction"
    :on-state-update="onStateUpdate"
    :on-error="showErrors"
  />
  <ul v-if="errors.length" data-testid="errors">
    <li v-for="(e, i) in errors" :key="i">
      {{ e.message }}<template v-if="e.hint"> ({{ e.hint }})</template>
    </li>
  </ul>
</template>
```

Pass `onAction` to receive button presses (`continue_conversation` with the label, or the
action's own event), `toolProvider` to answer `Query()`/`Mutation()` calls, and show `errors` to
the model to correct its output (see "Errors and the correction loop").

## Components in depth

### 1. Define a component

A renderer receives `props` (the evaluated props), `renderNode` and `statementId`. A plain
function component gets all three; a component with a `props` option gets the ones it declares;
any other component without a `props` option gets `props` and `renderNode` as attrs (as in 0.4).
`componentRenderProps` declares all three:

```ts
// greeting.ts
import { componentRenderProps, defineComponent } from "@openuidev/vue-lang";
import { defineComponent as defineVueComponent, h, type PropType } from "vue";
import { z } from "zod/v4";

const GreetingProps = z.object({
  name: z.string().describe("The person's name"),
  mood: z.enum(["happy", "excited"]).optional().describe("Tone of the greeting"),
});

const GreetingView = defineVueComponent({
  props: {
    ...componentRenderProps,
    props: { type: Object as PropType<z.infer<typeof GreetingProps>>, required: true as const },
  },
  setup: (p) => () =>
    h(
      "div",
      { class: p.props.mood === "excited" ? "text-xl font-bold" : "" },
      `Hello, ${p.props.name}!`,
    ),
});

export const Greeting = defineComponent({
  name: "Greeting",
  description: "Displays a greeting message",
  props: GreetingProps,
  component: GreetingView,
});
```

An SFC works too: `defineProps<ComponentRenderProps<P>>()` declares the same three props.

#### A custom input bound to `$state`

Mark the prop with `reactive()` and read it with `useStateField`. Bound to a `$variable`
(`TextField("q", $query)`), it reads and writes the variable; otherwise it is a form field.
Assigning `field.value` calls `field.setValue`, so `v-model="field.value"` binds an input.

```vue
<!-- TextField.vue -->
<script setup lang="ts">
import { useStateField, type ComponentRenderProps, type StateField } from "@openuidev/vue-lang";

const p =
  defineProps<ComponentRenderProps<{ name: string; value: StateField<string | undefined> }>>();
const field = useStateField(
  () => p.props.name,
  () => p.props.value,
);
</script>

<template>
  <input v-model="field.value" :name="field.name" />
</template>
```

```ts
import { defineComponent, reactive } from "@openuidev/vue-lang";
import { z } from "zod/v4";
import TextFieldView from "./TextField.vue";

export const TextField = defineComponent({
  name: "TextField",
  description: "Text input; bind value to a $variable",
  props: z.object({ name: z.string(), value: reactive(z.string().optional()) }),
  component: TextFieldView,
});
```

### 2. Create a library

```ts
// library.ts
import { createLibrary } from "@openuidev/vue-lang";
import { Greeting } from "./greeting";

export const library = createLibrary({
  components: [Greeting /* , ... */],
  root: "Greeting", // the component a program's `root` statement calls
});
```

### 3. Generate a system prompt

```ts
const systemPrompt = library.prompt({
  preamble: "You are a helpful assistant.",
  additionalRules: ["Always greet the user by name."],
  examples: ['root = Greeting("Alice", "happy")'],
});
```

### 4. Render streamed output

```vue
<!-- AssistantMessage.vue -->
<script setup lang="ts">
import { Renderer, type ActionEvent, type OpenUIError } from "@openuidev/vue-lang";
import { library } from "./library";

defineProps<{ response: string | null; isStreaming: boolean }>();

function handleAction(event: ActionEvent) {
  console.log("Action:", event.type, event.params);
}

function handleError(errors: OpenUIError[]) {
  console.warn(errors);
}
</script>

<template>
  <Renderer
    :response="response"
    :library="library"
    :is-streaming="isStreaming"
    :on-action="handleAction"
    :on-error="handleError"
  />
</template>
```

`response` is the raw model output, or a stored message written with `buildMessage`. An
OpenUI Cloud scripts section in a stored message is cut out; an invalid one is reported to
`onError` as `parse-failed` (`Invalid scripts bundle`), as in react-lang, and the content still
renders.

### 5. Compose your own loading and error views

`Renderer` without a slot renders the content with a loading indicator. To place the loading and
failure views yourself, put the slot components under one `Renderer.Root` (or under `Renderer`,
whose default slot replaces its default content). They share that root's runtime:

```vue
<script setup lang="ts">
import { Renderer, type OpenUIError } from "@openuidev/vue-lang";
import { library } from "./library";

defineProps<{ response: string | null; isStreaming: boolean }>();

// Tools for Query() and Mutation(): a map of async functions, or an MCP client
const toolProvider = {
  list_tickets: async (args: Record<string, unknown>) =>
    (await fetch(`/api/tickets?status=${String(args["status"])}`)).json(),
};

function onError(errors: OpenUIError[]) {
  // Send fixable errors back to the model; retry data-source failures instead
  console.warn(errors);
}
</script>

<template>
  <Renderer.Root
    :response="response"
    :library="library"
    :is-streaming="isStreaming"
    :tool-provider="toolProvider"
    :on-error="onError"
  >
    <div style="position: relative">
      <Renderer.Content class="message" />
      <Renderer.QueryLoading>Loading data…</Renderer.QueryLoading>
      <Renderer.QueryError>
        <div role="alert">
          <p>We couldn't load your data. Please try again.</p>
          <Renderer.Retry>Try again</Renderer.Retry>
        </div>
      </Renderer.QueryError>
    </div>
  </Renderer.Root>
</template>
```

- `Renderer.Root` owns the runtime and renders only its slot; the slot components can sit inside
  your own wrappers. Do not create another root per slot.
- `Renderer.Content` renders the generated components in one `div` that takes your attributes.
  It keeps them mounted while queries load or fail, dims them while loading, and hides them while
  a failure shows.
- `Renderer.QueryLoading` shows its slot while queries load, unless a failure shows. Without a
  slot it renders `queryLoader`, or the default spinner (positioned absolutely, so give it a
  `position: relative` container).
- `Renderer.QueryError` shows its slot when queries fail and renders nothing without one.
- `Renderer.Retry` is a button that retries the failed queries. It is disabled while loading and
  when nothing failed, takes button attributes, and a click handler can call
  `event.preventDefault()` to skip the retry.
- `Renderer.DefaultContent` is what `Renderer` renders without a slot, to compose with your own.
- `useRendererQuery()` in a component under the root returns a ref of
  `{ isLoading, errors, retry, isRetrying }` for your own markup.

## Migrating

### From 0.4 to 1.3

1.3 runs on `@openuidev/lang-core` `~1.3.0` and its renderer runtime, and follows
`@openuidev/react-lang` 1.3:

- If your app depends on `@openuidev/lang-core` directly, upgrade it to 1.3 alongside vue-lang, so
  the app does not end up with two copies of lang-core.
- **zod 4.0.8 or later.** `library.extend` with a component placed in a slot or overriding a component calls a zod helper added in 4.0.8 (it throws "mergeDefs is not a function" on zod 3.25 and 4.0.0–4.0.7), so the zod peer range is `^4.0.8` (0.4: `^3.25.0 || ^4.0.0`).
- `createLibrary` returns a raw (never proxied) library; `library.extend()` derives one.
- `RenderNodeResult` is `VNode | VNode[] | string | null`: arrays render as keyed fragments, and
  `renderNode` returns `null` for nothing, as in 0.4.
- Components with a `props` option receive only the render props they declare (`props`,
  `renderNode`, `statementId`); a plain function component receives all three; a component
  without a `props` option receives `props` and `renderNode` as attrs, as in 0.4.
- Attributes on `<Renderer>` (`class`, `style`, `id`, `data-*`, listeners) land on its root
  `div`, as in 0.4 (with a default slot, there is no root `div` and they are not applied).
  Unlike 0.4, which always rendered that `div`, `Renderer` renders nothing until the response
  has a root (a `null` response, or a stream before its `root =` statement): until then your
  `class` and `style` have no element, so a min-height or placeholder background set on
  `<Renderer>` does not show. Put such styles on your own wrapper element.
- A custom `queryLoader` renders in flow at the top of the content, as in react-lang. 0.4
  wrapped it in an absolutely positioned box at the top-right corner; to keep that placement,
  position the loader yourself (the default spinner still positions itself there).
- `OpenUIContextValue` adds `epoch` (bumped on every store or query notification),
  `storeSnapshot`, `querySnapshot`, `applyDefault`, `getParseResult` and `queryManager`;
  `evaluationContext`, `queryManager` and `store` are live getters. Element boundaries
  report render errors through the runtime.
- `triggerAction` returns a Promise and accepts an action plan, a legacy `{ type, params }` or nothing.
- `isStreaming` (context and `useIsStreaming()`) is true while streaming or while a stored
  message has not reached its end line.
- `useIsStreaming()` and `useIsQueryLoading()` return `Readonly<Ref<boolean>>` (0.4: `Ref<boolean>`):
  read `.value`; assigning to it no longer type-checks.
- `useSetDefaultValue` takes getters or refs for `formName`, `name` and `defaultValue`, and runs
  as an effect after mount and whenever its inputs or the field's value change, as react-lang's
  does: an emptied field gets its default again.
- `FormValidationContextValue` is lang-core's `FieldValidator` plus `errors`, one reactive
  object (destructuring it keeps it current, as in 0.4).
- Query loading shows on the render after mount (queries are submitted in an effect, as in
  react-lang), not in the first render.
- Errors reach `onError` aggregated (warnings included); without `onError`, one `console.error`.
- `ToolProviderInput` is lang-core's type.
- `ActionConfig` and `LibraryJSONSchema` are no longer exported, as in react-lang:
  `import type { ActionConfig } from "@openuidev/lang-core/runtime"` and
  `import type { LibraryJSONSchema } from "@openuidev/lang-core"`.
- A stored message without a `root =` statement renders the first statement that calls the library's root component and reports a `no-root` warning, as in react-lang.

## Rules for apps

- **Keep the library at module scope.** Build it once: a new library starts a new message, so its
  state resets and its queries run again.
- **In Nuxt, import `defineComponent` and `reactive` from `@openuidev/vue-lang` explicitly.** Nuxt
  auto-imports Vue's versions: Vue's `defineComponent` silently drops the prop signature and Vue's
  `reactive` throws.

## Errors and the correction loop

See [Reliability](https://www.openui.com/docs/openui-lang/reliability) for how to send `onError`'s
errors back to the model.

## Known differences and limits

- No provenance (`readSourceTarget`, `bindSource`), `useDataSources`, `WithPreviewRenderer` or
  observability publishing: these react-lang APIs have no Vue counterpart yet.
- As in React, an element's boundary catches only errors thrown while the element renders: its
  component's setup, render and mount or update hooks, its children's too, and watchers that run
  because the element's props changed. Those are reported through `onError` as `render-error`,
  and the element keeps its last good render; the app's `errorHandler` is not called. Errors
  from event handlers, from watchers run by other state (a `$variable` another component writes,
  a ref of the app) and from async code go to the app's `errorHandler`; 0.4 caught them all. An
  inner component of an element re-rendering on its own is outside that window, so its render
  error goes to the app too.

## API Reference

### Component Definition

| Export                      | Description                                                                                                          |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------- |
| `defineComponent(config)`   | Define a single component with a name, Zod props schema, description, and Vue renderer                               |
| `defineFunction(config)`    | A library function the model calls as `@Name(...)` ([docs](https://openui.com/docs/openui-lang/functions))           |
| `defineAction(config)`      | A custom action step a button can run, delivered to `onAction` ([docs](https://openui.com/docs/openui-lang/actions)) |
| `createLibrary(definition)` | A library from components, functions and actions; `library.extend()` derives a new one                               |
| `action()`                  | Schema for an action prop (one step, or `Action([...])`)                                                             |
| `reactive(schema)`          | Marks a prop as bindable to a `$variable`; read it with `useStateField()`                                            |

Library functions must be pure: a renderer may call them more than once per update (react-lang does too).

### Rendering

| Export                                                                                   | Description                                                                                                            |
| :--------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| `Renderer`                                                                               | Vue component that parses and renders OpenUI Lang output                                                               |
| `Renderer.Root`, `.Content`, `.DefaultContent`, `.QueryLoading`, `.QueryError`, `.Retry` | Slots to compose your own presentation around one runtime (`Renderer` without a default slot renders `DefaultContent`) |
| `useRendererQuery()`                                                                     | Query loading, failures and `retry` of the nearest Renderer root                                                       |

**`RendererProps`:**

| Prop            | Type                                                | Description                                                                     |
| :-------------- | :-------------------------------------------------- | :------------------------------------------------------------------------------ |
| `response`      | `string \| null`                                    | Raw OpenUI Lang text from the model                                             |
| `library`       | `Library`                                           | Component library from `createLibrary()`                                        |
| `isStreaming`   | `boolean`                                           | Whether the model is still streaming (disables form interactions)               |
| `onAction`      | `(event: ActionEvent) => void`                      | Callback when a component triggers an action                                    |
| `onStateUpdate` | `(state: Record<string, unknown>) => void`          | Called whenever the state changes; declared defaults do not call it             |
| `initialState`  | `Record<string, any>`                               | State to restore: `$`-prefixed keys are bindings, everything else is form state |
| `onParseResult` | `(result: ParseResult \| null) => void`             | Callback when the parse result changes                                          |
| `toolProvider`  | `Record<string, Function> \| McpClientLike \| null` | Tool provider for executing `Query()` and `Mutation()` tool calls               |
| `queryLoader`   | `Component \| VNode \| null`                        | Custom loading spinner / loader component shown during query loading            |
| `onError`       | `(errors: OpenUIError[]) => void`                   | Callback triggered with structured, LLM-friendly errors                         |

`RendererProps<typeof library>` types `onAction`'s event by the library's custom actions (a union
discriminated on `type`), for props you build in script, such as a wrapper component's props or
`h(Renderer, props)`. In a template, `:on-action` takes an `ActionEvent`.

#### Errors and the parser

`onError` receives `OpenUIError` objects: `source` (`parser`, `runtime`, `query`, `mutation`),
`code`, `message`, and when known `statementId`, `component`, `path`, `toolName`, `hint`, and
`severity: "warning"` for programs that still render. It is called with `[]` once they are resolved.

Parsers take the library's JSON Schema, not the library itself:

```ts
import { createParser } from "@openuidev/vue-lang";

const parser = createParser(library.toJSONSchema(), library.root);
const result = parser.parse(output);
```

`result.meta.errors` holds structured errors with a `code`: `missing-required`,
`null-required`, `type-mismatch`, `unknown-component`, `unknown-function`, `excess-args`,
`inline-reserved`, `no-root`. The parser stays permissive and renders what it can; a component
missing a required prop is dropped. `meta.unresolved` lists names referenced but never defined;
during streaming these are expected forward references.

### Composables

Use these inside component renderers to interact with the rendering context:

| Composable                   | Description                                                                                                                  |
| :--------------------------- | :--------------------------------------------------------------------------------------------------------------------------- |
| `useIsStreaming()`           | Whether the model is still streaming                                                                                         |
| `useIsQueryLoading()`        | Whether any Query is currently fetching data                                                                                 |
| `useRenderNode()`            | Render child element nodes                                                                                                   |
| `useTriggerAction()`         | Trigger an action event                                                                                                      |
| `useGetFieldValue()`         | Get a form field's current value                                                                                             |
| `useSetFieldValue()`         | Set a form field's value                                                                                                     |
| `useSetDefaultValue()`       | Set a field's default value                                                                                                  |
| `useFormName()`              | Get the current form's name                                                                                                  |
| `useStateField(name, value)` | A field bound to a `$variable` (props marked with `reactive()`) or a form field; pass getters or refs; `field.value` is live |

A component renderer receives `props`, `renderNode` and `statementId` (those it declares, or all three for a plain function component): declare them with `componentRenderProps`. Read state through these composables: they are tracked, so the component re-renders when the state it reads changes.

### Form Validation

| Export                   | Description                                           |
| :----------------------- | :---------------------------------------------------- |
| `useFormValidation()`    | Access form validation state                          |
| `createFormValidation()` | Create a form validation context                      |
| `validate(value, rules)` | Run validation rules against a value                  |
| `builtInValidators`      | Built-in validators (required, email, min, max, etc.) |

### Types

```ts
import type {
  Library,
  LibraryDefinition,
  DefinedComponent,
  ComponentRenderer,
  ComponentRenderProps,
  ComponentGroup,
  PromptOptions,
  RendererProps,
  RenderNodeResult,
  SubComponentOf,
  ActionEvent,
  ElementNode,
  ParseResult,
} from "@openuidev/vue-lang";
```

## Tool Provider Support (Queries & Mutations)

OpenUI Lang connects to your backend through tools. You can register a `toolProvider` to handle data fetching (`Query()`) and updates (`Mutation()`) natively in Vue:

```vue
<template>
  <Renderer
    :response="response"
    :library="library"
    :tool-provider="toolProvider"
    :query-loader="SpinnerComponent"
    :on-error="handleErrors"
  />
</template>

<script setup lang="ts">
import { Renderer, type OpenUIError } from "@openuidev/vue-lang";
import { library } from "./library";
import SpinnerComponent from "./Spinner.vue";

defineProps<{ response: string | null }>();

const toolProvider = {
  async get_server_health() {
    const res = await fetch(`/api/health`);
    return res.json();
  },
  async create_ticket(args: Record<string, unknown>) {
    const res = await fetch(`/api/tickets`, {
      method: "POST",
      body: JSON.stringify(args),
    });
    return res.json();
  },
};

function handleErrors(errors: OpenUIError[]) {
  console.error("OpenUI Errors:", errors);
}
</script>
```

## JSON Schema Output

Libraries can also produce a JSON Schema representation of their components:

```ts
const schema = library.toJSONSchema();
// schema.$defs["Card"]     → { properties: {...}, required: [...] }
// schema.$defs["Greeting"] → { properties: {...}, required: [...] }
```

## Documentation

- [OpenUI Lang guide](https://openui.com/docs/openui-lang)
- [Language specification 1.0](https://openui.com/docs/openui-lang/specification)
- [Source on GitHub](https://github.com/thesysdev/openui/tree/main/packages/vue-lang)

## License

[MIT](https://github.com/thesysdev/openui/blob/main/LICENSE)

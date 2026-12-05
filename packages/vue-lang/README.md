# @openuidev/vue-lang

Vue 3 bindings for OpenUI Lang. Define model-renderable Vue components, generate prompts from those definitions, and render streamed OpenUI Lang in a Vue app.

[![npm version](https://img.shields.io/npm/v/@openuidev/vue-lang)](https://www.npmjs.com/package/@openuidev/vue-lang)
[![monthly downloads](https://img.shields.io/npm/dm/@openuidev/vue-lang)](https://www.npmjs.com/package/@openuidev/vue-lang)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://github.com/thesysdev/openui/blob/main/LICENSE)

**Links:** [OpenUI Lang docs](https://openui.com/docs/openui-lang) | [GitHub repo](https://github.com/thesysdev/openui)

## Install

```bash
npm install @openuidev/vue-lang zod
# or
pnpm add @openuidev/vue-lang zod
```

**Peer dependencies:** `vue ^3.5.28`, `zod ^4.0.8`

This package runs on `@openuidev/lang-core` 1.3 (OpenUI Lang 1.0), at parity with `@openuidev/react-lang`: reactive `$state`, queries and mutations, action plans, custom actions and library functions. Parsing, state, queries, actions and error collection run in lang-core's renderer runtime (`@openuidev/lang-core/runtime`); this package is the Vue view layer over it.

## Overview

`@openuidev/vue-lang` brings the OpenUI Lang runtime to Vue:

1. **Define Vue components** that a model is allowed to call, with Zod schemas for props.
2. **Generate prompts** from the component library.
3. **Render streamed output** with `<Renderer>` as OpenUI Lang arrives.

## Quick Start

Components are SFCs that type their props from a Zod schema. Keep the schemas in a `.ts` file:
the SFCs import their types, and the library imports both.

```ts
// schemas.ts
import { z } from "zod/v4";
import { action } from "@openuidev/vue-lang";

export const StackSchema = z.object({ children: z.array(z.unknown()) });
export const TextSchema = z.object({ text: z.string() });
export const ButtonSchema = z.object({ label: z.string(), action: action().optional() });
```

```vue
<!-- Stack.vue -->
<script setup lang="ts">
import { RenderNode, type ComponentRenderProps } from "@openuidev/vue-lang";
import type { StackSchema } from "./schemas";

const p = defineProps<ComponentRenderProps<typeof StackSchema>>();
</script>

<template>
  <div class="stack"><RenderNode :value="p.props.children" /></div>
</template>
```

```vue
<!-- Text.vue -->
<script setup lang="ts">
import type { ComponentRenderProps } from "@openuidev/vue-lang";
import type { TextSchema } from "./schemas";

const p = defineProps<ComponentRenderProps<typeof TextSchema>>();
</script>

<template>
  <p>{{ p.props.text }}</p>
</template>
```

```vue
<!-- Button.vue -->
<script setup lang="ts">
import { useIsStreaming, useTriggerAction, type ComponentRenderProps } from "@openuidev/vue-lang";
import type { ButtonSchema } from "./schemas";

const p = defineProps<ComponentRenderProps<typeof ButtonSchema>>();
const triggerAction = useTriggerAction();
const isStreaming = useIsStreaming();
</script>

<template>
  <button :disabled="isStreaming" @click="triggerAction(p.props.label, undefined, p.props.action)">
    {{ p.props.label }}
  </button>
</template>
```

```ts
// library.ts
import { createLibrary, defineComponent } from "@openuidev/vue-lang";
import ButtonView from "./Button.vue";
import { ButtonSchema, StackSchema, TextSchema } from "./schemas";
import StackView from "./Stack.vue";
import TextView from "./Text.vue";

/** Built once at module scope: every message shares the library and its cached schema. */
export const library = createLibrary({
  root: "Stack",
  components: [
    defineComponent({
      name: "Stack",
      description: "Vertical stack of children",
      props: StackSchema,
      component: StackView,
    }),
    defineComponent({
      name: "Text",
      description: "A paragraph of text",
      props: TextSchema,
      component: TextView,
    }),
    defineComponent({
      name: "Button",
      description: "A button that runs its action",
      props: ButtonSchema,
      component: ButtonView,
    }),
  ],
});
```

```vue
<!-- AssistantMessage.vue -->
<script setup lang="ts">
import { ref } from "vue";
import { Renderer, type ActionEvent, type OpenUIError } from "@openuidev/vue-lang";
import { library } from "./library";

defineProps<{ response: string | null; isStreaming: boolean }>();
const errors = ref<OpenUIError[]>([]);

function onAction(event: ActionEvent) {
  // continue_conversation: send event.humanFriendlyMessage as the next user turn
  console.log(event.type, event.humanFriendlyMessage);
}
</script>

<template>
  <Renderer
    :response="response"
    :library="library"
    :is-streaming="isStreaming"
    @action="onAction"
    @error="errors = $event"
  />
  <ul v-if="errors.length">
    <li v-for="(e, i) in errors" :key="i">{{ e.message }}</li>
  </ul>
</template>
```

`@action` receives button presses (`continue_conversation` with the label, or the action's own
event), `@error` the errors to show the model so it corrects its output (see "Errors and the
correction loop"), and `@state-update` the state. They bind the `onAction`, `onError` and
`onStateUpdate` props, and are type-checked like them.

## Components in depth

### 1. Define a component

`defineProps<ComponentRenderProps<typeof Schema>>()` declares the three render props: `props`
(the evaluated props, typed from the schema), `renderNode` and `statementId`.
`ComponentRenderProps<P>` also takes a props type. Props may be incomplete while the model
streams; a component missing a required prop is not rendered.

`<RenderNode :value="...">` renders child elements (an element, an array, a string) in a
template. In a render function, call `p.renderNode(value)` instead.

```ts
// schemas.ts
export const CardSchema = z.object({
  title: z.string().describe("The card's heading"),
  children: z.array(z.unknown()),
  tone: z.enum(["plain", "accent"]).optional(),
});
```

```vue
<!-- Card.vue -->
<script setup lang="ts">
import { RenderNode, type ComponentRenderProps } from "@openuidev/vue-lang";
import type { CardSchema } from "./schemas";

const p = defineProps<ComponentRenderProps<typeof CardSchema>>();
</script>

<template>
  <section :class="['card', p.props.tone]">
    <h3>{{ p.props.title }}</h3>
    <RenderNode :value="p.props.children" />
  </section>
</template>
```

```ts
// card.ts
import { defineComponent } from "@openuidev/vue-lang";
import CardView from "./Card.vue";
import { CardSchema } from "./schemas";

export const Card = defineComponent({
  name: "Card",
  description: "A titled card of content",
  props: CardSchema,
  component: CardView,
});
```

#### A custom input bound to `$state`

Mark the prop with `reactive()` and read it with `useStateField`. Bound to a `$variable`
(`TextField("q", $query)`), it reads and writes the variable; otherwise it is a form field.
Assigning `field.value` calls `field.setValue`, so `v-model="field.value"` binds an input.
Use `field.value` directly; destructuring `value` gives a snapshot.

```ts
// schemas.ts
import { reactive } from "@openuidev/vue-lang";

export const TextFieldSchema = z.object({
  name: z.string(),
  value: reactive(z.string().optional()),
});
```

```vue
<!-- TextField.vue -->
<script setup lang="ts">
import { useStateField, type ComponentRenderProps } from "@openuidev/vue-lang";
import type { TextFieldSchema } from "./schemas";

const p = defineProps<ComponentRenderProps<typeof TextFieldSchema>>();
const field = useStateField(
  () => p.props.name,
  () => p.props.value,
);
</script>

<template>
  <input v-model="field.value" :name="field.name" />
</template>
```

### 2. Create a library

```ts
// library.ts
import { createLibrary } from "@openuidev/vue-lang";
import { Card } from "./card";

export const library = createLibrary({
  components: [Card /* , ... */],
  root: "Card", // the component a program's `root` statement calls
});
```

### 3. Generate a system prompt

```ts
const systemPrompt = library.prompt({
  preamble: "You are a helpful assistant.",
  additionalRules: ["Group related content in Cards."],
  examples: ['root = Card("Hello", [])'],
});
```

`openui generate` and a server that does not compile `.vue` files, such as a Nuxt server route,
cannot load a library that imports them; write its spec from your app with `library.toSpec()`
and pass it to `generateSystemPrompt` from `@openuidev/lang-core` there.

### 4. Render streamed output

See `AssistantMessage.vue` in the Quick Start. `response` is the raw model output, or a stored
message written with `buildMessage`. An OpenUI Cloud scripts section in a stored message is cut
out; an invalid one is reported to `onError` as `parse-failed`, and the content still renders.

With custom actions (`defineAction`), `@action`'s event is typed by the library's actions:

```vue
<Renderer
  :response="response"
  :library="library"
  @action="(e) => e.type === 'CopyToClipboard' && copy(e.params.text)"
/>
```

### 5. Compose your own loading and error views

`Renderer` without a slot renders the content with a loading indicator. To place the loading and
failure views yourself, put the slot components under one `RendererRoot` (or under `Renderer`,
whose default slot replaces its default content). They share that root's runtime:

```vue
<script setup lang="ts">
import {
  RendererContent,
  RendererQueryError,
  RendererQueryLoading,
  RendererRetry,
  RendererRoot,
  type OpenUIError,
} from "@openuidev/vue-lang";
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
  <RendererRoot
    :response="response"
    :library="library"
    :is-streaming="isStreaming"
    :tool-provider="toolProvider"
    :on-error="onError"
  >
    <div style="position: relative">
      <RendererContent class="message" />
      <RendererQueryLoading>Loading data…</RendererQueryLoading>
      <RendererQueryError>
        <div role="alert">
          <p>We couldn't load your data. Please try again.</p>
          <RendererRetry>Try again</RendererRetry>
        </div>
      </RendererQueryError>
    </div>
  </RendererRoot>
</template>
```

- `RendererRoot` owns the runtime and renders only its slot; the slot components can sit inside
  your own wrappers. Do not create another root per slot.
- `RendererContent` renders the generated components in one `div` that takes your attributes.
  It keeps them mounted while queries load or fail, dims them while loading, and hides them while
  a failure shows.
- `RendererQueryLoading` shows its slot while queries load, unless a failure shows. Without a
  slot it renders `queryLoader`, or the default spinner (positioned absolutely, so give it a
  `position: relative` container).
- `RendererQueryError` shows its slot when queries fail and renders nothing without one.
- `RendererRetry` is a button that retries the failed queries. It is disabled while loading and
  when nothing failed, takes button attributes, and a click handler can call
  `event.preventDefault()` to skip the retry.
- `RendererDefaultContent` is what `Renderer` renders without a slot, to compose with your own.
- `Renderer.Root`, `Renderer.Content` and so on name the same components; `Renderer.Root` also
  types `@action`'s event by the library's custom actions.
- `useRendererQuery()` in a component under the root returns a ref of
  `{ isLoading, errors, retry, isRetrying }` for your own markup.

## Migrating

### From 0.4 to 1.3

1.3 runs on `@openuidev/lang-core` `~1.3.0` and its renderer runtime, and follows
`@openuidev/react-lang` 1.3:

- If your app depends on `@openuidev/lang-core` directly, upgrade it to 1.3 alongside vue-lang, so
  the app does not end up with two copies of lang-core.
- The zod peer range is `^4.0.8` (0.4: `^3.25.0 || ^4.0.0`), which `library.extend` with slots or overrides needs.
- `createLibrary` returns a raw (never proxied) library; `library.extend()` derives one.
- `RenderNodeResult` is `VNode | VNode[] | string | null`: arrays render as keyed fragments, and
  `renderNode` returns `null` for nothing, as in 0.4.
- Components with a `props` option receive only the render props they declare (`props`,
  `renderNode`, `statementId`); a plain function component receives all three; a component
  without a `props` option receives `props` and `renderNode` as attrs, as in 0.4.
- Attributes on `<Renderer>` (`class`, `style`, `id`, `data-*`, listeners) land on its root
  `div`, as in 0.4 (with a default slot, there is no root `div` and they are not applied).
  Unlike 0.4, `Renderer` renders nothing until the response has a root, so put placeholder
  styles such as a min-height on your own wrapper.
- A custom `queryLoader` renders in flow, as in react-lang (0.4: an absolutely positioned box at
  the top right).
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
- A stored message without a `root =` statement renders the first statement that calls the library's root component and reports a `no-root` warning, as in react-lang.

## Rules for apps

- **Keep the library at module scope.** Build it once: a new library starts a new message, so its
  state resets and its queries run again.
- **In Nuxt, import `defineComponent` and `reactive` from `@openuidev/vue-lang` explicitly,** as Nuxt
  auto-imports Vue's own versions.

## Errors and the correction loop

See [Reliability](https://www.openui.com/docs/openui-lang/reliability) for how to send `onError`'s
errors back to the model.

## Known differences and limits

- Server rendering: `$state` defaults and `initialState` are applied on the client (react-lang behaves the same).
- No provenance (`readSourceTarget`, `bindSource`), `useDataSources`, `WithPreviewRenderer` or
  observability publishing: these react-lang APIs have no Vue counterpart yet.
- As in React, an element's boundary catches only errors thrown while the element renders
  (setup, render, mount and update hooks, and watchers run by its props changing); they reach
  `onError` as `render-error`. Errors from event handlers, other watchers and async code go to
  the app's `errorHandler` (0.4 caught them all).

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

| Export                                                                                                                     | Description                                                                                                                                               |
| :------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Renderer`                                                                                                                 | Vue component that parses and renders OpenUI Lang output                                                                                                  |
| `RendererRoot`, `RendererContent`, `RendererDefaultContent`, `RendererQueryLoading`, `RendererQueryError`, `RendererRetry` | Slots to compose your own presentation around one runtime, also `Renderer.Root` etc. (`Renderer` without a default slot renders `RendererDefaultContent`) |
| `useRendererQuery()`                                                                                                       | Query loading, failures and `retry` of the nearest Renderer root                                                                                          |
| `RenderNode`                                                                                                               | `<RenderNode :value="...">` renders child elements in a component's template                                                                              |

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

Bind the callbacks as props (`:on-action`) or as events (`@action`, `@error`, `@state-update`,
`@parse-result`). `<Renderer>` and `Renderer.Root` type `@action`'s event by the library's custom
actions, as `RendererProps<typeof library>` does in script; without custom actions it is an
`ActionEvent`.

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
| `useRenderNode()`            | Render child element nodes in a render function (`<RenderNode>` in a template)                                               |
| `useTriggerAction()`         | Trigger an action event                                                                                                      |
| `useGetFieldValue()`         | Get a form field's current value                                                                                             |
| `useSetFieldValue()`         | Set a form field's value                                                                                                     |
| `useSetDefaultValue()`       | Set a field's default value                                                                                                  |
| `useFormName()`              | Get the current form's name                                                                                                  |
| `useStateField(name, value)` | A field bound to a `$variable` (props marked with `reactive()`) or a form field; pass getters or refs; `field.value` is live |

A component renderer receives `props`, `renderNode` and `statementId` (those it declares, or all three for a plain function component): declare them with `defineProps<ComponentRenderProps<typeof Schema>>()`, or `componentRenderProps` in a render function. Read state through these composables: they are tracked, so the component re-renders when the state it reads changes.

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
  ActionConfig,
  ActionEvent,
  ElementNode,
  LibraryJSONSchema,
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

## Appendix: render functions

A component can be a render function instead of an SFC. A plain function receives all three
render props; with `defineComponent` from Vue, spread `componentRenderProps` into `props` and
type `props` from the schema. Pass `renderNode`'s result to `h()` in a children array.

```ts
import { componentRenderProps, defineComponent } from "@openuidev/vue-lang";
import { defineComponent as defineVueComponent, h, type PropType } from "vue";
import type { z } from "zod/v4";
import { CardSchema, StackSchema } from "./schemas";

const Stack = defineComponent({
  name: "Stack",
  description: "Vertical stack of children",
  props: StackSchema,
  component: (p) => h("div", { class: "stack" }, [p.renderNode(p.props.children)]),
});

const CardView = defineVueComponent({
  props: {
    ...componentRenderProps,
    props: { type: Object as PropType<z.infer<typeof CardSchema>>, required: true as const },
  },
  setup: (p) => () => h("section", [h("h3", p.props.title), p.renderNode(p.props.children)]),
});
```

## Documentation

- [OpenUI Lang guide](https://openui.com/docs/openui-lang)
- [Language specification 1.0](https://openui.com/docs/openui-lang/specification)
- [Source on GitHub](https://github.com/thesysdev/openui/tree/main/packages/vue-lang)

## License

[MIT](https://github.com/thesysdev/openui/blob/main/LICENSE)

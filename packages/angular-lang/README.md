# @openuidev/angular-lang

Angular bindings for OpenUI Lang. Define model-renderable Angular components, generate prompts from those definitions, and render streamed OpenUI Lang in an Angular app.

[![npm version](https://img.shields.io/npm/v/@openuidev/angular-lang)](https://www.npmjs.com/package/@openuidev/angular-lang)
[![monthly downloads](https://img.shields.io/npm/dm/@openuidev/angular-lang)](https://www.npmjs.com/package/@openuidev/angular-lang)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://github.com/thesysdev/openui/blob/main/LICENSE)

**Links:** [OpenUI Lang docs](https://openui.com/docs/openui-lang) | [GitHub repo](https://github.com/thesysdev/openui)

## Install

```bash
npm install @openuidev/angular-lang @openuidev/lang-core
# or
pnpm add @openuidev/angular-lang @openuidev/lang-core
```

**Peer dependencies:** `@angular/core`, `@angular/common`, `zod ^4.0.8`

This package is a thin Angular view layer over the `@openuidev/lang-core` 1.3 runtime
(`@openuidev/lang-core/runtime`): parsing, state, queries, mutations, actions and error
collection run in lang-core, the same code `@openuidev/react-lang` runs on. It depends on
`@openuidev/lang-core ~1.3.0`; upgrade lang-core alongside it (see [Migration from 0.4](#migration-from-04)).

## Overview

`@openuidev/angular-lang` brings the OpenUI Lang runtime to Angular:

1. **Define Angular components** that a model is allowed to call, with Zod schemas for props.
2. **Generate prompts** from the component library.
3. **Render streamed output** with `Renderer` / `<openui-renderer>` as OpenUI Lang arrives.

## Quick Start

One file: three components bound to their schemas, the library, and a view that renders a
streamed message and shows its errors. `defineComponent` checks that each component's `props`
input accepts what its schema produces, so a schema paired with the wrong component does not
compile.

```ts openui-quickstart
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  signal,
} from "@angular/core";
import { z } from "zod/v4";
import {
  OpenUiRenderNodeComponent,
  OpenUiRendererComponent,
  action,
  createLibrary,
  defineComponent,
  injectIsStreaming,
  injectTriggerAction,
  type ActionEvent,
  type OpenUIError,
} from "@openuidev/angular-lang";

const stackSchema = z.object({ children: z.array(z.unknown()) });
@Component({
  selector: "qs-stack",
  imports: [OpenUiRenderNodeComponent],
  template: `<div class="qs-stack"><openui-render-node [value]="props.children" /></div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StackView {
  @Input({ required: true }) props!: z.infer<typeof stackSchema>;
}

const textSchema = z.object({
  text: z.string(),
  size: z.enum(["default", "large-heavy"]).optional(),
});
@Component({
  selector: "qs-text",
  template: `@if (props.size === "large-heavy") {
      <h2>{{ props.text }}</h2>
    } @else {
      <p>{{ props.text }}</p>
    }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TextView {
  @Input({ required: true }) props!: z.infer<typeof textSchema>;
}

const buttonSchema = z.object({
  label: z.string(),
  action: action().optional(),
  variant: z.enum(["primary", "secondary"]).optional(),
});
@Component({
  selector: "qs-button",
  template: `<button [disabled]="isStreaming()" (click)="press()">{{ props.label }}</button>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ButtonView {
  @Input({ required: true }) props!: z.infer<typeof buttonSchema>;
  private readonly trigger = injectTriggerAction();
  protected readonly isStreaming = injectIsStreaming();
  press(): void {
    void this.trigger(this.props.label, undefined, this.props.action);
  }
}

/** Built once at module scope: every message shares the library and its cached schema. */
export const library = createLibrary({
  root: "Stack",
  components: [
    defineComponent({
      name: "Stack",
      description: "Vertical stack of children",
      props: stackSchema,
      component: StackView,
    }),
    defineComponent({
      name: "TextContent",
      description: "A paragraph of text",
      props: textSchema,
      component: TextView,
    }),
    defineComponent({
      name: "Button",
      description: "A button that runs its action",
      props: buttonSchema,
      component: ButtonView,
    }),
  ],
});

@Component({
  selector: "quick-start-view",
  imports: [OpenUiRendererComponent],
  template: ` <openui-renderer
      [response]="source"
      [isStreaming]="isStreaming"
      [library]="library"
      [toolProvider]="toolProvider"
      [initialState]="initialState"
      (action)="action.emit($event)"
      (stateUpdate)="stateUpdate.emit($event)"
      (error)="errors.set($event)"
    />
    @if (errors().length) {
      <ul data-testid="errors">
        @for (e of errors(); track $index) {
          <li>
            {{ e.message }}
            @if (e.hint) {
              ({{ e.hint }})
            }
          </li>
        }
      </ul>
    }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuickStartView {
  @Input({ required: true }) source!: string;
  @Input({ required: true }) isStreaming!: boolean;
  @Input({ required: true }) toolProvider!: OpenUiRendererComponent["toolProvider"];
  @Input() initialState: Record<string, unknown> | undefined;
  @Output() readonly action = new EventEmitter<ActionEvent>();
  @Output() readonly stateUpdate = new EventEmitter<Record<string, unknown>>();
  protected readonly library = library;
  protected readonly errors = signal<OpenUIError[]>([]);
}
```

- `source` is the raw model output (or a stored message written with `buildMessage`), growing as
  it streams; set `isStreaming` to `false` when the stream ends.
- `toolProvider` answers `Query()` and `Mutation()`: a map of async functions, or an MCP client.
  Each call reads the current provider, so a new object is used by the next fetch without a
  refetch.
- `(action)` receives button events (`continue_conversation` carries the form state); send them
  back to the model as the next user turn.
- The prompt for the model comes from the same library: `library.prompt({ preamble, examples })`.
- Signal inputs work too: `readonly props = input.required<z.infer<typeof textSchema>>()`
  (with JIT and no Angular CLI, also add `@Input({ isSignal: true, alias: "props", required: true } as Input)`).

## API Reference

### Component Definition

| Export                      | Description                                                                                                                                                                                        |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defineComponent(config)`   | Define a single component with a name, Zod props schema, description, and Angular renderer                                                                                                         |
| `defineFunction(config)`    | A library function the model calls as `@Name(...)` ([docs](https://openui.com/docs/openui-lang/functions))                                                                                         |
| `defineAction(config)`      | A custom action step a button can run, delivered to `(action)` as `{ type: name, params }` ([docs](https://openui.com/docs/openui-lang/actions))                                                   |
| `createLibrary(definition)` | A library from components, functions and actions                                                                                                                                                   |
| `library.extend(extension)` | Derive a new library (`LibraryExtension`: components `add` / `override` / `remove`, functions and actions `add`); the base stays untouched. Create it at module scope: parsers memoize by identity |
| `action()`                  | Schema for an action prop (one step, or `Action([...])`)                                                                                                                                           |
| `reactive(schema)`          | Marks a prop as bindable to a `$variable`; read it with `injectStateField()`                                                                                                                       |

Library functions must be pure: a renderer may call them more than once per update (react-lang does too).

```ts
import {
  action,
  createLibrary,
  defineAction,
  defineFunction,
  reactive,
} from "@openuidev/angular-lang";
import { z } from "zod/v4";

const Percent = defineFunction({
  name: "Percent",
  description: "part as a percentage of total",
  params: z.object({ part: z.number(), total: z.number() }),
  returns: z.number(),
  fn: ({ part, total }) => (total ? (part / total) * 100 : 0),
});
const Share = defineAction({
  name: "Share",
  description: "share the result",
  params: z.object({ to: z.string() }),
});
// In a component's props: an action prop, and a prop a `$variable` can bind both ways
const buttonProps = z.object({ label: z.string(), action: action().optional() });
const inputProps = z.object({ name: z.string(), value: reactive(z.string().optional()) });

export const library = createLibrary({
  components: [Greeting],
  root: "Greeting",
  functions: [Percent],
  actions: [Share],
});
```

### Rendering

| Export                                        | Description                                                    |
| :-------------------------------------------- | :------------------------------------------------------------- |
| `Renderer`                                    | Standalone Angular component class for OpenUI Lang rendering   |
| `OpenUiRendererComponent`                     | Named Angular component export for the same renderer           |
| `<openui-renderer>`                           | Renderer selector used in templates                            |
| `RenderNode` / `<openui-render-node [value]>` | Renders a prop value (element, array, text) inside a component |

`response` may also be a stored message with protocol markers (`buildMessage` / `parseMessage`).
Without projected content the Renderer shows its default content. Project slots to compose your own
(react-lang `Renderer.Root` + slots):

```html
<openui-renderer [response]="response" [library]="library" [toolProvider]="tools">
  <openui-renderer-query-loading />
  <openui-renderer-content />
  <openui-renderer-query-error>
    Data failed to load <button openuiRendererRetry>Retry</button>
  </openui-renderer-query-error>
</openui-renderer>
```

| Slot                                | Description                                                                                           |
| :---------------------------------- | :---------------------------------------------------------------------------------------------------- |
| `<openui-renderer-default-content>` | What the Renderer shows without projected content: content dimmed while queries load, with the loader |
| `<openui-renderer-content>`         | Generated content; hidden while queries fail                                                          |
| `<openui-renderer-query-loading>`   | Projected content (or the loader) while queries load and none failed                                  |
| `<openui-renderer-query-error>`     | Projected content while queries fail                                                                  |
| `button[openuiRendererRetry]`       | Retries failed queries; disabled while loading or when nothing failed                                 |
| `injectRendererQuery()`             | `Signal<{ isLoading, errors, retry, isRetrying }>` of the nearest Renderer                            |

Angular creates projected content even while its slot is hidden. Wrap a slot's content in an
`<ng-template>` to create it only while the slot shows (as react-lang renders a slot's children).

**Inputs:**

| Input          | Type                                                                                        | Description                                                                             |
| :------------- | :------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------- |
| `response`     | `string \| null`                                                                            | OpenUI Lang text from the model, or a stored message with protocol markers              |
| `library`      | `Library \| null`                                                                           | Component library from `createLibrary()`; `null` (e.g. `lib$ \| async`) renders nothing |
| `isStreaming`  | `boolean`                                                                                   | Whether the model is still streaming                                                    |
| `initialState` | `Record<string, unknown>`                                                                   | State to restore: `$`-prefixed keys are binding defaults, the rest is form state        |
| `toolProvider` | `ToolProviderInput` (`Record<string, (args) => Promise<unknown>> \| McpClientLike \| null`) | Tool provider for `Query()` and `Mutation()` calls; a new identity is a new provider    |
| `queryLoader`  | `Type<unknown> \| null`                                                                     | Component shown while queries load (default: a spinner)                                 |

**Outputs:**

| Output          | Payload                   | Description                                                   |
| :-------------- | :------------------------ | :------------------------------------------------------------ |
| `(action)`      | `ActionEvent`             | A component triggered an action (the only action channel)     |
| `(stateUpdate)` | `Record<string, unknown>` | The state store changed (declared defaults do not count)      |
| `(parseResult)` | `ParseResult \| null`     | The parse result changed                                      |
| `(error)`       | `OpenUIError[]`           | Structured errors, `[]` when resolved (see [Errors](#errors)) |

#### Errors

`(error)` emits the current list of structured `OpenUIError`s whenever it changes: parser and
validation errors, runtime evaluation errors, render errors and query errors together. It emits
`[]` when they are resolved, and once when a new response starts streaming (errors are not
reported while streaming, so a correction loop sees a clean slate). Without an `(error)` listener
the Renderer logs them once with `console.error`.

```ts
interface OpenUIError {
  source: "parser" | "runtime" | "query" | "mutation";
  code: OpenUIErrorCode;
  message: string; // human and LLM readable
  statementId?: string; // the statement to patch, e.g. "header"
  component?: string; // component type, e.g. "BarChart" or "Query"
  path?: string; // prop path, e.g. "/title"
  toolName?: string; // query and mutation errors
  hint?: string; // actionable fix context: available components, signatures
  severity?: "warning"; // the program still renders; absent means error
}
```

| Code                | Meaning                                                                                     |
| :------------------ | :------------------------------------------------------------------------------------------ |
| `missing-required`  | Required prop absent with no default                                                        |
| `null-required`     | Required prop explicitly null with no default                                               |
| `unknown-component` | Component name not found in the library                                                     |
| `inline-reserved`   | `Query()` or `Mutation()` used inline as a value instead of as a top-level statement        |
| `excess-args`       | More positional arguments than the schema defines                                           |
| `type-mismatch`     | An argument does not match the prop's type                                                  |
| `unknown-function`  | `@Name(...)` is not a built-in, library function or action step; the call evaluates to null |
| `query-cycle`       | Queries read each other's results in a cycle, so none of them runs                          |
| `no-root`           | No usable `root` statement (a warning when another statement renders instead)               |
| `runtime-error`     | Evaluating an expression failed                                                             |
| `render-error`      | An Angular component threw while rendering; its last good element is shown instead          |
| `parse-exception`   | The parser threw                                                                            |
| `parse-failed`      | The response is not openui-lang at all                                                      |
| `tool-not-found`    | A `Query()` or `Mutation()` tool is not provided                                            |
| `tool-error`        | A query tool threw                                                                          |
| `mcp-error`         | An MCP tool call returned an MCP error envelope                                             |

Errors with `severity: "warning"` describe a program that still renders (for example `no-root`
when there is no `root` statement and the first statement calling the root component renders
instead); filter on it to decide whether to ask the model for a fix. In a correction loop, send the
non-warning errors (message, statementId, hint) back to the model and stream its patch, merged
with `mergeStatements`:

```ts
onError(errors: OpenUIError[]) {
  const fixable = errors.filter((e) => e.severity !== "warning");
  if (fixable.length) this.requestFix(fixable); // your call to the model
}
```

Each element has its own error boundary (react-lang's ElementErrorBoundary). A component that
throws is destroyed, and a fresh instance renders the last element that rendered well in its
place (nothing if there is none, or if that throws too). Its `render-error` is reported once
streaming has ended. On the next change of its element, the state, query results or the streaming
flag, that instance takes the element again; the error clears when it renders.

### Parser and prompt (server-side)

Parsers take the library's JSON Schema, not the library itself:

```ts
import { createParser, createStreamingParser } from "@openuidev/angular-lang";

const parser = createParser(library.toJSONSchema(), library.root);
const result = parser.parse(output);

const streaming = createStreamingParser(library.toJSONSchema(), library.root);
streaming.push(chunk); // returns the latest ParseResult; push(chunk, true) once the stream ends
```

`result.meta.errors` holds the structured validation errors above. The parser stays permissive and
renders what it can. `meta.unresolved` lists names referenced but never defined; during streaming
these are expected forward references.

| Export                                                   | Description                                                                                |
| :------------------------------------------------------- | :----------------------------------------------------------------------------------------- |
| `createParser(schema, rootName?)`                        | A one-shot parser: `parse(text)` returns a `ParseResult`                                   |
| `createStreamingParser(schema, rootName?)`               | An incremental parser: `push(chunk, complete?)`, `set(fullText, complete?)`, `getResult()` |
| `generatePrompt(spec)` / `generateSystemPrompt(spec)`    | Prompt text from a prompt spec (`library.prompt()` builds one from a library)              |
| `mergeStatements(existing, patch, rootId?)`              | Merge a patch into a program; patch statements replace existing ones by name               |
| `buildMessage({ content, context?, attributes?, end? })` | Write a stored message with its marker lines                                               |
| `parseMessage(raw, { streaming? })`                      | Split a stored message into `{ content, context, attributes, end }`                        |

Stored messages are described in the [message protocol](https://openui.com/docs/openui-lang/message-protocol).

### Context Helpers

Use these inside Angular component renderers to interact with the OpenUI runtime.
Call injection helpers in a constructor or field initializer (hooks such as `ngOnChanges` are
not injection contexts).

| Helper                                 | Description                                                                                                                                                                                                                                                          |
| :------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `injectOpenUiContext()`                | Access the full OpenUI runtime context                                                                                                                                                                                                                               |
| `injectRenderNode()`                   | Returns its argument unchanged (react-lang parity); render children with `<openui-render-node [value]>`                                                                                                                                                              |
| `injectTriggerAction()`                | Trigger an action event                                                                                                                                                                                                                                              |
| `injectIsStreaming()`                  | Return a `Signal<boolean>` that tracks whether the model is streaming                                                                                                                                                                                                |
| `injectIsQueryLoading()`               | Return a `Signal<boolean>` that tracks whether any query is loading                                                                                                                                                                                                  |
| `injectGetFieldValue()`                | Read a form field's current value                                                                                                                                                                                                                                    |
| `injectSetFieldValue()`                | Set a form field's value                                                                                                                                                                                                                                             |
| `injectFormName()`                     | `Signal<string \| undefined>`: the enclosing form's name                                                                                                                                                                                                             |
| `injectStateField()`                   | Returns `(name, value) => StateField` (react-lang `useStateField`): a `$binding` reads and writes the store, anything else is a form field. Tracks the store in templates and `computed()`. Assigning `value` calls `setValue`, so `[(ngModel)]="field().value"` binds an input                                                                           |
| `injectStore()`                        | Access the underlying store                                                                                                                                                                                                                                          |
| `injectEvaluationContext()`            | Access the runtime evaluation context                                                                                                                                                                                                                                |
| `injectSetDefaultValue(() => options)` | react-lang `useSetDefaultValue`: an effect that hands `{ formName, componentType, name, existingValue, defaultValue }` to the runtime, which writes the default once streaming finishes unless the user set a value. Re-runs when the signals `options` reads change |
| `OPENUI_CONTEXT`                       | Injection token of the nearest Renderer's `OpenUiContextValue`                                                                                                                                                                                                       |
| `OPENUI_FORM_NAME`                     | Injection token of the enclosing form's name, a `Signal<string \| undefined>`; provide it from a Form component (`provideOpenUiForm()` does)                                                                                                                         |

Capture the streaming/loading signals once during component construction, then
call them in templates or event handlers:

```ts
readonly isStreaming = injectIsStreaming();
readonly isQueryLoading = injectIsQueryLoading();
// Template: <button [disabled]="isStreaming() || isQueryLoading()">Submit</button>
```

The full context's `isStreaming` and `isQueryLoading` properties remain boolean
getters backed by those reactive values. Reading them in a template also tracks
updates. `getFieldValue(formName, name)` tracks store changes when called from a
template or `computed()`, including components whose OpenUI props never change.
Read the field inside that reactive consumer instead of saving its initial value.

### Form Validation

| Export                                       | Description                                                                        |
| :------------------------------------------- | :--------------------------------------------------------------------------------- |
| `injectFormValidation()`                     | Access form validation state                                                       |
| `createFormValidation()`                     | Create a validation context                                                        |
| `provideFormValidation()`                    | Provide validation state to Angular subtrees                                       |
| `provideOpenUiForm()` / `injectOpenUiForm()` | Providers for a Form component: its name signal (set it from props) and validation |
| `validate(value, rules)`                     | Run validation rules against a value                                               |
| `builtInValidators`                          | Built-in validators such as required, email, min, and max                          |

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
  ActionEvent,
  ActionPlan,
  ElementNode,
  ParseResult,
  OpenUIError,
  LibraryExtension,
  McpClientLike,
  OpenUiContextValue,
  RendererQueryState,
  StateField,
  ToolProvider,
} from "@openuidev/angular-lang";
```

| Type                 | Description                                                                                                                                              |
| :------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `StateField<T>`      | `{ name, value, setValue(value), isReactive }`, returned by `injectStateField()`                                                                         |
| `LibraryExtension`   | The argument of `library.extend()`                                                                                                                       |
| `OpenUiContextValue` | What `injectOpenUiContext()` returns: library, streaming and loading flags, store, field accessors, `triggerAction`, `evaluationContext`, `queryManager` |
| `RendererQueryState` | `{ isLoading, errors, retry, isRetrying }`, from `injectRendererQuery()`                                                                                 |

## Tool Provider Support

OpenUI Lang connects to your backend through tools. You can register a `toolProvider` to handle data fetching (`Query()`) and updates (`Mutation()`) natively in Angular:

```ts
toolProvider = {
  async get_server_health() {
    const res = await fetch("/api/health");
    return res.json();
  },
  async create_ticket(args: Record<string, unknown>) {
    const res = await fetch("/api/tickets", {
      method: "POST",
      body: JSON.stringify(args),
      headers: { "Content-Type": "application/json" },
    });
    return res.json();
  },
};
```

The renderer accepts either:

- a plain async function map
- an MCP-like client with `callTool({ name, arguments })`

## Migration from 0.4

- **Runtime moved to lang-core.** The package no longer carries its own state, actions, errors,
  tool provider or bundle reader; `@openuidev/lang-core ~1.3.0` provides them through
  `@openuidev/lang-core/runtime`. Nothing to change in templates.
- **zod 4.0.8 or later.** `library.extend` with a component placed in a slot or overriding a component calls a zod helper added in 4.0.8 (it throws "mergeDefs is not a function" on zod 3.25 and 4.0.0–4.0.7), so the zod peer range is `^4.0.8` (0.4: `^3.25.0 || ^4.0.0`).
- **Upgrade `@openuidev/lang-core` alongside.** If your app depends on `@openuidev/lang-core`
  directly, upgrade it to 1.3 with angular-lang, so the app does not end up with two copies of
  lang-core.
- **`defineComponent` checks props.** A component's `props` input must accept the schema's output
  type (`z.infer`); the compiler names both types when it does not. Fix the component's props type
  (for an `action()` prop, type it `ActionPlan | ActionConfig`, with `ActionConfig` from
  `@openuidev/lang-core/runtime`: the schema's static type is the
  v0.1 config, the evaluated value an `ActionPlan`). A component without a `props` input accepts
  any schema.
- **`setDefaultValue` is deprecated** (kept for one minor, same arguments and rule as 0.4; its
  `formName` also takes the signal `injectFormName()` returns, so
  `setDefaultValue({ formName: injectFormName(), ... })` keeps type-checking). Use
  `injectSetDefaultValue(() => options)`; the runtime holds the rule
  (`OpenUiContextValue.applyDefault` for a one-off call). `SetDefaultValueOptions` no longer has
  `isStreaming` (`setDefaultValue` still accepts it).
- **A `setDefaultValue` call in `ngOnChanges` still writes the default of a streamed reply.**
  0.4 ran `ngOnChanges` again when streaming ended; 1.3 keeps the element's props, so
  `ngOnChanges` does not run then, and the call made while streaming writes its default once
  streaming ends, unless the field has a value by then (development builds log one deprecation
  warning). To drop the deprecated call, move it to the constructor:
  `ngOnChanges() { setDefaultValue({ formName, componentType, name, existingValue, defaultValue, isStreaming }, this.openUi) }`
  becomes
  `constructor() { injectSetDefaultValue(() => ({ formName: this.formName(), componentType, name: this.props().name, existingValue: this.openUi.getFieldValue(this.formName(), this.props().name), defaultValue: this.props().defaultValue })) }`,
  with `props` kept in a signal set from `ngOnChanges` (or a signal `input()`), and `isStreaming`
  dropped.
- **`OpenUiToolProvider` is now `ToolProviderInput`** (the old name stays for one minor).
- `ActionConfig` and `LibraryJSONSchema` are no longer exported, as in react-lang:
  `import type { ActionConfig } from "@openuidev/lang-core/runtime"` and
  `import type { LibraryJSONSchema } from "@openuidev/lang-core"`.
- `parse`, `resolveStateField`, `stripReactiveAssign`, `OpenUIErrorCode` and `ValidationErrorCode` are no longer re-exported; import them from `@openuidev/lang-core`.
- **`injectFormName()` returns a `Signal<string | undefined>`** (read it as `formName()`). 0.4
  code that passes its result on as the form name (`getFieldValue`, `setFieldValue`,
  `triggerAction`, `setDefaultValue`) keeps working: these take a `FormNameArg` and read the
  signal. Code that uses the result as a string must call it: a signal is always truthy, so
  `@if (formName)` is now true outside a form too (write `@if (formName())`). `<openui-render-node
[formName]="...">` still gives the rendered components their form name; a Form built with
  `provideOpenUiForm()` does not need it.
- **`OPENUI_FORM_NAME` holds a signal.** Its type is
  `InjectionToken<Signal<string | undefined>>` (0.4 held the name itself). Code that provides it
  must provide a signal (`useValue: signal("contact")` or `computed(...)`); a plain string no
  longer works.
- **`OpenUiRendererComponent` no longer has `ngOnChanges` or `ngOnDestroy`.** Its input setters
  feed signals and it cleans up when Angular destroys it. A subclass or test that calls these
  methods directly must stop: set inputs with `componentRef.setInput()` and destroy the component
  instead.
- **First instances are created in place.** A component's first instance is created in its
  `RenderNode`'s container (so server-rendered HTML can hydrate), and its `ngOnInit` sees a
  connected host. An instance that retries after a render error renders detached until it
  replaces the fallback, so measure the DOM in `afterNextRender`.
- **No more `appRef`-attached roots per element.** Elements are views of their `RenderNode`'s
  `ViewContainerRef`; a failed first mount holds its index without a DOM node.
- **State initializes after mount, as in react-lang:** server-rendered HTML does not show
  declared `$var` defaults or restored `initialState`.
- A stored message without a `root =` statement renders the first statement that calls the library's root component and reports a `no-root` warning, as in react-lang.
- **`<openui-renderer>`'s host is `display: contents`** (0.4: `display: block`), and the
  `.openui-renderer-shell`, `.openui-renderer-content`, `.openui-renderer-loading`,
  `.openui-query-loader` and `.openui-default-loader` classes are gone. The default content is the
  same markup as react-lang: a `position: relative` `div` (with `aria-busy` while queries load)
  holding the loader and a `div` that dims the content while queries load. Styles that targeted
  the host as a box (width, margin, padding, borders) or those classes no longer apply: put them
  on your own wrapper, or project `<openui-renderer-content>` and the other slots and style those.
  Nothing renders until the response has a root.
- **A custom `queryLoader` renders in flow**, at the top of the content, as in react-lang. 0.4
  wrapped it in an absolutely positioned box at the top-right corner; to keep that placement,
  position the loader component yourself (the default spinner still positions itself there).
- **`library` is a required input** (`@Input({ required: true })`): a template without
  `[library]` no longer compiles.
- **`OpenUiContextValue` changed shape.** It no longer has `reportParseResult`, `reportErrors`,
  `reportError` or `clearError` (the runtime reports parse results and errors through the
  renderer's outputs), and it requires `storeSnapshot`, `revision`, `applyDefault`,
  `getParseResult` and `queryManager`. Code that builds its own context object for
  `<openui-render-node [context]>` or `OPENUI_CONTEXT` must provide the new members (or pass on
  the context `injectOpenUiContext()` returns).

## Known differences from react-lang

- A component that throws while Angular refreshes it for one of its own local signals reaches
  Angular's `ErrorHandler`, not `(error)`. React catches every render in the element's error
  boundary; here the boundary covers the renders the Renderer drives (new props, state, query
  results, the streaming flag).
- Local component state does not survive a render error: the last good element renders in a new
  instance (React remounts its last valid children too). While the element keeps failing, each
  retry renders in a separate instance that replaces the fallback only once it renders, so the
  fallback is not remounted per retry; recovery costs one remount.
- A component that throws while tearing down: when the Renderer removes one element, the error
  goes to Angular's `ErrorHandler` and the other elements are still torn down; when the whole
  Renderer is destroyed, Angular tears its views down and the error propagates as in any Angular
  view tree.
- Omitted react-lang exports: provenance (`readSourceTarget`), `useDataSources`,
  `WithPreviewRenderer` / `useRendererPreview`, and React's context objects (`FormNameContext`,
  `FormValidationContext`: use `OPENUI_FORM_NAME`, `OPENUI_FORM_VALIDATION`).

## API parity with react-lang

| react-lang                                     | angular-lang                                                                                                                                      |
| :--------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Renderer` and its slots                       | `<openui-renderer>` (`OpenUiRendererComponent`, alias `Renderer`) with projected `openui-renderer-*` slots; `Renderer.Root` is the element itself |
| `useRendererQuery`                             | `injectRendererQuery`                                                                                                                             |
| `createLibrary`, `defineComponent`             | same names                                                                                                                                        |
| context hooks `use*`                           | `inject*`                                                                                                                                         |
| `useCreateFormValidation`, `useFormValidation` | `createFormValidation`, `injectFormValidation` (over lang-core's `createFieldValidator`)                                                          |
| `ToolProviderInput`                            | `ToolProviderInput` (and `OpenUiToolProvider` for one minor)                                                                                      |

## Errors and the correction loop

`(error)` emits `[]` once when a new response starts streaming and the current list once it ends.
See [Reliability](https://www.openui.com/docs/openui-lang/reliability) for how to send them back
to the model.

## Component Authoring Contract

Angular components registered with `defineComponent()` declare the inputs they use; the
renderer sets only declared ones:

- `props` (the evaluated props; required)
- `renderNode` and `statementId` (optional)

Declare `props` as a signal input so templates, `computed()` and effects follow it without a
mirrored signal:

```ts
@Component({ template: `<h2>{{ props().title }}</h2>` })
export class Heading {
  readonly props = input.required<{ title: string }>();
}
```

With the Angular CLI or AOT that is all. In JIT without the CLI (no JIT transform), also give the
field the decorator the transform would add: `@Input({ isSignal: true, alias: "props", required: true } as Input)`.

Nested rendering, state access, query loading state, and action dispatch all flow through the injected OpenUI context.

## Testing Locally

From the workspace root:

```bash
pnpm --filter @openuidev/angular-lang test
pnpm --filter @openuidev/angular-lang typecheck
pnpm --filter @openuidev/angular-lang build
pnpm --filter @openuidev/angular-lang lint:check
pnpm --filter @openuidev/angular-lang format:check
pnpm --filter @openuidev/angular-lang pack
```

This package declares its development Node.js runtime through
`devEngines.runtime`. With the repository's pinned pnpm version, installation
provisions Node.js 24.15.0 and package scripts use it without changing the Node.js
version used by other workspace packages.

`ng-packagr` builds the library into this package's `dist/` folder. The package
manifest declares the runtime and type entry points directly, and `pnpm pack`
resolves workspace and catalog dependencies when creating the archive. It does
not publish to npm.

Suggested manual smoke-test flow:

1. Register a tiny standalone library with two or three demo components.
2. Render a static response.
3. Render nested child references through `<openui-render-node [value]>`.
4. Hydrate `initialState` and confirm field reads.
5. Trigger `setFieldValue()` and verify `(stateUpdate)`.
6. Execute a `Query()` through a mock `toolProvider`.
7. Execute a `Mutation()` through a `run` action step.
8. Confirm custom `queryLoader` behavior during an in-flight query.
9. Confirm `(error)` receives structured parser, tool, and render errors.

## JSON Schema Output

Libraries can also produce a JSON Schema representation of their components:

```ts
const schema = library.toJSONSchema();
// schema.$defs["Greeting"] -> { properties: {...}, required: [...] }
```

## Documentation

- [OpenUI Lang guide](https://openui.com/docs/openui-lang)
- [Language specification 1.0](https://openui.com/docs/openui-lang/specification)
- [Source on GitHub](https://github.com/thesysdev/openui/tree/main/packages/angular-lang)

## License

[MIT](https://github.com/thesysdev/openui/blob/main/LICENSE)

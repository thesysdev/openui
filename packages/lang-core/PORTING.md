# Porting OpenUI to a view framework

`@openuidev/lang-core/runtime` is the kit a renderer is built on. A port supplies views (components,
slots, an error boundary) and wires one **message runtime** per rendered message into its framework's
reactivity. Everything else — parsing, the Cloud bundle gate, state, queries, mutations, actions,
error collection — lives in the runtime.

```ts
import { createMessageRuntime } from "@openuidev/lang-core/runtime";

const rt = createMessageRuntime(() => ({ onAction, onStateUpdate, onError, onParseResult }));
```

The callbacks function is read on every call, so passing new callback functions never re-creates
anything.

## 1. The calls and when to make them

| Call                       | When                                       | Vue                                          | Svelte 5                     | Angular                                                        |
| -------------------------- | ------------------------------------------ | -------------------------------------------- | ---------------------------- | -------------------------------------------------------------- |
| `view = rt.derive(inputs)` | every render, from the props               | `computed` (result in `shallowRef`)          | `$derived`                   | `computed` over input signals                                  |
| `tree = rt.evaluate(view)` | every render, after `derive`               | `computed` reading the epoch `shallowRef`    | `$derived` reading the epoch | `computed` reading the epoch signal                            |
| `rt.mount(view)`           | once, client only, after the first render  | `onMounted`                                  | `onMount`                    | `afterNextRender` (which also commits)                         |
| `rt.commit(view)`          | after every render (view or epoch changed) | `watch([view, epoch], …, { flush: "post" })` | `$effect`                    | `effect` on view and epoch, `afterNextRender(…, { injector })` |
| `rt.unmount()`             | when the message leaves                    | `onUnmounted`                                | `onMount` cleanup            | `DestroyRef.onDestroy`                                         |
| `rt.subscribe`             | bridge into the framework                  | `shallowRef`s                                | `$state.raw`                 | `signal`s                                                      |

- `derive` and `evaluate` are pure: no store write, no notification. Server renders run only these two.
  A port that called `onParseResult` and `onError` during server rendering calls
  `rt.reportOnServer(view)` there (server only; nothing is mounted).
- `commit` is keyed: each step runs only when its inputs changed, so calling it more often than needed
  is safe and cheap. Its fixed order is: reconcile the query manager, initialize state, sync queries,
  sync mutations, report errors, deliver the parse result.
- `subscribe` fires for store and query changes only (the **epoch**). Input changes reach the port
  through its own reactivity on `view`.
- Render errors never bump the epoch, so a failing boundary cannot retrigger itself.

`createHeadlessMessage` in `src/runtime/message/__tests__/headless.ts` (a test helper, not exported) is
the reference driver: derive, evaluate, mount or
commit on each input, and a re-render in a microtask after each epoch change. Read it before writing a
port.

## 2. Never branch on runtime state

A port never tests `blocked`, streaming or bundle completeness to decide whether to run
something. The runtime holds every gate. A view may _display_ `view.isStreaming` (for example to
disable inputs); it must not use it to skip a runtime call. `view.isStreaming` is what components
see: the input is streaming or a framed response is incomplete. `view.inputStreaming` is the
`isStreaming` input as given; the runtime uses it for its own gates and views do not need it.

Keep raw identity: store `view` and `tree` without deep proxies (Vue `shallowRef`/`markRaw`, Svelte
`$state.raw`). The memo skips depend on object identity, and static elements keep the same props object
across store and query changes, so anything a component reads from renderer state (field value,
streaming, loading, form name, validation errors) must be reactive on its own.

## 3. Views

- `view.triggerAction(label, formName, action)` for buttons and other action sources.
- `view.getFieldValue(form, name)` / `view.setFieldValue(form, componentType, name, value)` for fields.
  Scripted input goes through the same handler as typing (`input` events, not `change`).
- `view.retryQueries()` for a query error's retry button.
- Helpers that read streamed props take getters, never values captured at mount.
- `rendersSame(a, b)` decides whether an element must re-render.
- `reactive(schema)` marks a schema prop as reactive (`$binding`s kept); re-export it as the port's own.
- `createFieldValidator(cell)` holds form validation; the errors live in the framework's own cell
  (`{}` is its initial value). Validate on submit with the raw field value and on blur
  with the typed string; only primary Buttons whose plan has a validating step validate.

## 4. The boundary rule

Each element renders inside an error boundary that behaves like react-lang's:

1. On a render failure, report it with `rt.reportRenderError(renderErrorOf(typeName, thrown), owner)`
   (`owner` is the boundary). `renderErrorOf` builds the `render-error` with the standard message.
   The runtime ignores it while the input is streaming (`view.inputStreaming`).
2. Retry when the element changes (`!rendersSame(previous, next)`), when `view.isStreaming` changes, or
   when the epoch changes — not only when the element's own props change.
3. While failed, show the **last good element rendered afresh** (not a copy of old DOM, not a kept
   broken instance).
4. After every successful render, including a recovery, record it as the last good element and call
   `rt.clearRenderError(owner)`. Call it on unmount too.

## 5. The set-default rule

A component with a default value calls `view.applyDefault({ formName, componentType, name,
existingValue, defaultValue })` from an effect whenever any of those inputs changes. The runtime decides
whether to write: never while streaming, and only when `existingValue` is `undefined` and
`defaultValue` is not. The write is a store change, so `onStateUpdate` reports it like any other;
declared `$var` defaults and restored `initialState` never fire it.

## 6. React

react-lang does not use `derive`/`commit`. It calls the same building blocks through
`phasesOf(rt)` (from the `@internal` entry `@openuidev/lang-core/internal/react`, which ports may not import) from its own `useMemo`/`useEffect` slots with their original dependency lists, so React
stays the only memo authority for React and its timing is unchanged (StrictMode included).

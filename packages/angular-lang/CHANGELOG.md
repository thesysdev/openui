# @openuidev/angular-lang

## 1.3.2

### Patch Changes

- [#2056](https://github.com/thesysdev/openui/pull/2056) [`d66a63f`](https://github.com/thesysdev/openui/commit/d66a63fa34554c5174103bbd13885f35dab9be65) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `refresh()` in Vue, Svelte and Angular, as in react-lang: it runs every query again, keeping the filters and the data on screen, and does nothing while one is still loading. Read it next to `retry` from `useRendererQuery()`, `getRendererQuery()` or `injectRendererQuery()`. It is undefined when the program has no Query, so a refresh button can hide itself.
- Updated dependencies [[`d66a63f`](https://github.com/thesysdev/openui/commit/d66a63fa34554c5174103bbd13885f35dab9be65)]:
  - @openuidev/lang-core@1.4.2

## 1.3.1

### Patch Changes

- Updated dependencies [[`30eaeb6`](https://github.com/thesysdev/openui/commit/30eaeb604a2d91ea497cf1f4c7a7c80005f8e0ca), [`95a0dcf`](https://github.com/thesysdev/openui/commit/95a0dcf6c809c382ddb5fdecfa3445447e9ee973), [`4c1d477`](https://github.com/thesysdev/openui/commit/4c1d477677cb0f9a4d876f0dbe0e4906bc73a29a)]:
  - @openuidev/lang-core@1.4.0

## 1.3.0

### Minor Changes

- [#1803](https://github.com/thesysdev/openui/pull/1803) [`85304b6`](https://github.com/thesysdev/openui/commit/85304b63d5535ac5c0428140912aaa8d7ef4c489) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - angular-lang runs on lang-core's renderer runtime (`@openuidev/lang-core/runtime`, lang-core 1.3) and reaches react-lang's feature set: `$state`, queries and mutations, action plans, custom actions, library functions, form validation, structured errors through `(error)`, projected renderer slots (`<openui-renderer-content [hideContent]>` hides the content and keeps it mounted; `<ng-template openuiSlotContent>` creates a slot's content only while the slot shows) and an element error boundary that keeps the last valid render. It renders on the server without calling tools; declared state defaults apply in the browser, as in react-lang. New `injectStateField(() => ({ name, value }))` returns `{ name, value, isReactive }` signals; `value` is writable through the store, so `[(ngModel)]="field.value"` binds an input. `ComponentRenderProps<P>` also takes a Zod schema type. `(action)` is typed by the library's custom actions (`LibraryActionEvent<L>`, inferred from `[library]`), as react-lang's `onAction`. In development, an `inject*` helper called outside a component rendered by `<openui-renderer>` throws an error naming the helper (instead of Angular's NG0201). `injectRenderNode()` is deprecated (it returns its argument; render children with `<openui-render-node [value]>`).

  **Migration from 0.4**

  - **Runtime moved to lang-core.** The package no longer carries its own state, actions, errors, tool provider or bundle reader; `@openuidev/lang-core ~1.3.0` provides them through `@openuidev/lang-core/runtime` (the workspace lang-core, not the published 0.4). Nothing to change in templates.
  - **`rxjs` is no longer a peer dependency.**
  - **Upgrade `@openuidev/lang-core` alongside.** If your app depends on `@openuidev/lang-core` directly, upgrade it to 1.3 with angular-lang, so the app does not end up with two copies of lang-core.
  - **`defineComponent` checks props.** A component's `props` input must accept the schema's output type (`z.infer`); the compiler names both types when it does not. Fix the component's props type (for an `action()` prop, type it `ActionPlan | ActionConfig`, both exported by angular-lang: the schema's static type is the v0.1 config, the evaluated value an `ActionPlan`). A component without a `props` input accepts any schema.
  - **`setDefaultValue` is deprecated** (kept for one minor, same arguments and rule as 0.4; a default it writes at stream end now also fires `(stateUpdate)` once, as react-lang). Use `injectSetDefaultValue(() => options)`; the runtime holds the rule (`OpenUiContextValue.applyDefault` for a one-off call). `SetDefaultValueOptions` no longer has `isStreaming` (`setDefaultValue` still accepts it).
  - **A `setDefaultValue` call in `ngOnChanges` still works:** called while streaming, it writes its default once streaming ends. To migrate, call `injectSetDefaultValue(() => ({ ... }))` in the constructor, reading signal inputs, and drop `isStreaming`.
  - **`OpenUiToolProvider` is now `ToolProviderInput`** (the old name stays for one minor).
  - **`parse`, `resolveStateField`, `stripReactiveAssign`, `OpenUIErrorCode` and `ValidationErrorCode` are deprecated** (still exported, kept for one minor): import them from `@openuidev/lang-core`. For `parse`, `createParser(schema).parse(text)` also works; for `resolveStateField` in a component, use `injectStateField()`.
  - **`OpenUiRendererComponent` no longer has `ngOnChanges` or `ngOnDestroy`.** Its input setters feed signals and it cleans up when Angular destroys it. A subclass or test that calls these methods directly must stop: set inputs with `componentRef.setInput()` and destroy the component instead.
  - **First instances are created in place.** A component's first instance is created in its `RenderNode`'s container (so server-rendered HTML can hydrate), and its `ngOnInit` sees a connected host. An instance that retries after a render error renders detached until it replaces the fallback, so measure the DOM in `afterNextRender`.
  - **No more `appRef`-attached roots per element.** Elements are views of their `RenderNode`'s `ViewContainerRef`; a failed first mount holds its index without a DOM node.
  - **State initializes after mount, as in react-lang:** server-rendered HTML does not show declared `$var` defaults or restored `initialState`.
  - **A new `library` starts a new message:** its state resets and its queries run again (react-lang keeps them), so build the library once at module scope.
  - A stored message without a `root =` statement renders the first statement that calls the library's root component and reports a `no-root` warning, as in react-lang.
  - **`<openui-renderer>`'s host is `display: contents`** (0.4: `display: block`) and renders react-lang's default markup; the `.openui-renderer-shell`, `.openui-renderer-content`, `.openui-renderer-loading`, `.openui-query-loader` and `.openui-default-loader` classes are gone: put host styles on your own wrapper. Nothing renders until the response has a root.
  - **Component hosts get `display: contents` from a zero-specificity style** (0.4: an inline style), so a component's own `:host { display: ... }` now applies.
  - **A custom `queryLoader` renders in flow**, as in react-lang (0.4: an absolutely positioned box at the top right).
  - **`library` is a required input.** `OpenUiRendererProps` is generic over the library (`library: L | null`; 0.4: `Library`).
  - **`OpenUiContextValue` changed shape:** it drops `reportParseResult`, `reportErrors`, `reportError` and `clearError`, and requires `storeSnapshot`, `revision`, `applyDefault`, `getParseResult` and `queryManager`. `library` is readonly and `triggerAction` returns `Promise<void>` (0.4: `void | Promise<void>`). Code that builds its own `[context]` must provide them.
  - **Action and error types are wider:** `ActionStep` gains `custom_action`, `continue_conversation`'s `context` is `unknown` (0.4: `string`), and error codes add `unknown-function`, `query-cycle` and `no-root`. An exhaustive `switch` over them needs the new cases.
  - **An app's own `OPENUI_FORM_NAME` provider names the form** for the components under it (0.4 ignored it).
  - **Elements follow OpenUI state through inputs and signals.** Store reads through `injectStore()`, `injectGetFieldValue()`, `injectStateField()` and the context's signals update a component whatever its change detection. A component with eager change detection that shows a plain field it sets asynchronously (outside signals) needs `markForCheck()` or a signal, as anywhere in an OnPush tree.

### Patch Changes

- Updated dependencies [[`560f24d`](https://github.com/thesysdev/openui/commit/560f24ddd3161884d2c65f0011e9f852b6a20221), [`41b0cbf`](https://github.com/thesysdev/openui/commit/41b0cbf6e1f97e733041c43f3720cd1c5692e559), [`fd88769`](https://github.com/thesysdev/openui/commit/fd88769bc0af634e3c845918dd3c49187104d10a), [`026b3d6`](https://github.com/thesysdev/openui/commit/026b3d6e57e47c9cdc6fcfc1905210c863f10296), [`4cabaf6`](https://github.com/thesysdev/openui/commit/4cabaf6e3c8e572fb977062191d663e7b760e5fa), [`560f24d`](https://github.com/thesysdev/openui/commit/560f24ddd3161884d2c65f0011e9f852b6a20221)]:
  - @openuidev/lang-core@1.3.0

## 0.4.2

### Patch Changes

- [#1394](https://github.com/thesysdev/openui/pull/1394) [`5186585`](https://github.com/thesysdev/openui/commit/51865854eb16e259089b736bf480b10b2e42b2ad) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Update the README for OpenUI Lang 1.0: working snippets and links to the new docs pages.
- Updated dependencies [[`5186585`](https://github.com/thesysdev/openui/commit/51865854eb16e259089b736bf480b10b2e42b2ad)]:
  - @openuidev/lang-core@1.0.1

## 0.4.1

### Patch Changes

- Updated dependencies []:
  - @openuidev/lang-core@0.4.1

## 0.4.0

### Patch Changes

- Updated dependencies []:
  - @openuidev/lang-core@0.4.0

## 0.3.2

### Patch Changes

- Updated dependencies [[`7c8f5e9`](https://github.com/thesysdev/openui/commit/7c8f5e9ae2e914063f7b47fc131fd46a7e178985)]:
  - @openuidev/lang-core@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies [[`55df79c`](https://github.com/thesysdev/openui/commit/55df79c2ff645b4c24b03be9c798f57cdf36dd99)]:
  - @openuidev/lang-core@0.3.1

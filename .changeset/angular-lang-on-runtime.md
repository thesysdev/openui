---
"@openuidev/angular-lang": minor
---

angular-lang runs on lang-core's renderer runtime (`@openuidev/lang-core/runtime`, lang-core 1.3) and reaches react-lang's feature set: `$state`, queries and mutations, action plans, custom actions, library functions, form validation, structured errors through `(error)`, projected renderer slots (`<openui-renderer-content [hideContent]>` hides the content and keeps it mounted) and an element error boundary that keeps the last valid render. It renders on the server without calling tools; declared state defaults apply in the browser, as in react-lang. New `injectStateField(() => ({ name, value }))` returns `{ name, value, isReactive }` signals; `value` is writable through the store, so `[(ngModel)]="field.value"` binds an input. `ComponentRenderProps<P>` also takes a Zod schema type. In development, an `inject*` helper called outside a component rendered by `<openui-renderer>` throws an error naming the helper (instead of Angular's NG0201). `injectRenderNode()` is deprecated (it returns its argument; render children with `<openui-render-node [value]>`).

**Migration from 0.4**

- **Runtime moved to lang-core.** The package no longer carries its own state, actions, errors, tool provider or bundle reader; `@openuidev/lang-core ~1.3.0` provides them through `@openuidev/lang-core/runtime` (the workspace lang-core, not the published 0.4). Nothing to change in templates.
- **zod `^4.0.8`** (0.4: `^3.25.0 || ^4.0.0`): `library.extend` with slots or overrides needs it. `rxjs` is no longer a peer dependency.
- **Upgrade `@openuidev/lang-core` alongside.** If your app depends on `@openuidev/lang-core` directly, upgrade it to 1.3 with angular-lang, so the app does not end up with two copies of lang-core.
- **`defineComponent` checks props.** A component's `props` input must accept the schema's output type (`z.infer`); the compiler names both types when it does not. Fix the component's props type (for an `action()` prop, type it `ActionPlan | ActionConfig`, both exported by angular-lang: the schema's static type is the v0.1 config, the evaluated value an `ActionPlan`). A component without a `props` input accepts any schema.
- **`setDefaultValue` is deprecated** (kept for one minor, same arguments and rule as 0.4). Use `injectSetDefaultValue(() => options)`; the runtime holds the rule (`OpenUiContextValue.applyDefault` for a one-off call). `SetDefaultValueOptions` no longer has `isStreaming` (`setDefaultValue` still accepts it).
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
- **`library` is a required input.**
- **`OpenUiContextValue` changed shape:** it drops `reportParseResult`, `reportErrors`, `reportError` and `clearError`, and requires `storeSnapshot`, `revision`, `applyDefault`, `getParseResult` and `queryManager`. Code that builds its own `[context]` must provide them.

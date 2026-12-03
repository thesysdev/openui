---
"@openuidev/lang-core": minor
---

New entry `@openuidev/lang-core/runtime`: the renderer runtime (parsing, Cloud bundles, state, queries, mutations, actions and error collection for one rendered message) that the Vue, Svelte and Angular renderers are built on, with `rendersSame`, `createFieldValidator` and `reactive`.

`createRendererRuntime({ library, initialState, toolProvider, callbacks })` returns a runtime with `render(response, isStreaming)` (memoized `{ view, tree }`), `mount`, `commit`, `unmount`, `subscribe`, `refetch`, `retry`, `getParseResult`, `setRenderError` and `reportOnServer`. The entry resolves through `exports` (and `typesVersions` for types); tools that ignore `exports`, such as webpack 4 or Jest before 28, cannot load it.

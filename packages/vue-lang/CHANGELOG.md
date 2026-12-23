# @openuidev/vue-lang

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

- [#1802](https://github.com/thesysdev/openui/pull/1802) [`b96b22f`](https://github.com/thesysdev/openui/commit/b96b22f3cc6b703815cfa181c04125e5fb10cdd2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - vue-lang runs on lang-core's renderer runtime (`@openuidev/lang-core/runtime`, lang-core 1.3) and reaches react-lang's feature set: `$state`, queries and mutations, action plans, custom actions, library functions, form validation, structured errors through `onError`, renderer slots and an element error boundary that keeps the last valid render. The components are render functions (no `.vue` files ship). It depends on the workspace lang-core instead of the published 0.4. `useIsStreaming()` / `useIsQueryLoading()` return `Readonly<Ref<boolean>>`. Upgrade `@openuidev/lang-core` to 1.3 alongside if the app depends on it directly. `Renderer` renders nothing until the response has a root (0.4 always rendered its `div`), and a custom `queryLoader` renders in flow. An invalid scripts section in a stored message is reported as `parse-failed`. `RendererProps<typeof library>` types `onAction` by the library's custom actions (the default stays `ActionEvent`). See "Migrating" in the README. A new `library` starts a new message: its state resets and its queries run again (react-lang keeps them), so build the library once at module scope. `useStateField`'s `value` can be assigned (it calls `setValue`), so `v-model="field.value"` binds an input. `ComponentRenderProps<typeof Schema>` types `props` from the component's Zod schema (a props type still works), `<RenderNode :value="...">` renders child elements in a template, and `<Renderer>` and `Renderer.Root` are generic over the library, so `@action`'s event is typed by its custom actions.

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

## 0.3.0

### Minor Changes

- [#1069](https://github.com/thesysdev/openui/pull/1069) [`f8d9b92`](https://github.com/thesysdev/openui/commit/f8d9b92ff11d7aa0789d9c57e0a2d78cce817503) Thanks [@abhithesys](https://github.com/abhithesys)! - Adopt automated release management via changesets. The lang-family packages
  (`lang-core`, `react-lang`, `svelte-lang`, `vue-lang`) now version together as
  a fixed group; this release unifies them on a single version line.

### Patch Changes

- Updated dependencies [[`f8d9b92`](https://github.com/thesysdev/openui/commit/f8d9b92ff11d7aa0789d9c57e0a2d78cce817503)]:
  - @openuidev/lang-core@0.3.0

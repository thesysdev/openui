---
"@openuidev/svelte-lang": minor
---

svelte-lang runs on lang-core's renderer runtime (`@openuidev/lang-core/runtime`, lang-core 1.3) and reaches react-lang's feature set: `$state`, queries and mutations, action plans, custom actions, library functions, form validation, structured errors through `onError`, `Renderer` slots (`RendererRoot`, `RendererContent`, ...) and an element error boundary that keeps the last valid render. It depends on the workspace lang-core instead of the published 0.4. See "Migration from 0.4" in the README. The peer range is now `svelte >=5.20.4` (the lowest version the test suite passes on), and a new `initialState` adds or overwrites state as in react-lang instead of clearing forms it does not list. A new `library` starts a new message: its state resets and its queries run again (react-lang keeps them), so build the library once at module scope.

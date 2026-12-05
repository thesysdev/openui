---
"@openuidev/svelte-lang": minor
---

Version aligned with lang-core 1.3. svelte-lang now runs on lang-core's renderer runtime and matches react-lang's features: `$state`, queries and mutations, action plans, custom actions, library functions, structured errors via `onError`, `Renderer` slots and an element error boundary.

Breaking changes (see "Migration from 0.4" in the README):

- Peer ranges: `svelte ^5.50.3`, `zod ^4.0.8`. Upgrade `@openuidev/lang-core` to 1.3 if the app depends on it directly.
- `ActionConfig` and `LibraryJSONSchema` are no longer exported; import them from lang-core.
- `OpenUIContextValue` and `FormValidationContextValue` gain required fields; `triggerAction` returns `void | Promise<void>`.
- `Renderer` without children wraps the root in two `div`s, as react-lang.
- A new `initialState` adds or overwrites state instead of clearing unlisted forms.
- A new `library` starts a new message (state resets, queries rerun): build it once at module scope.

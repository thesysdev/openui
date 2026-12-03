---
"@openuidev/vue-lang": minor
---

vue-lang runs on lang-core's renderer runtime (`@openuidev/lang-core/runtime`, lang-core 1.3) and reaches react-lang's feature set: `$state`, queries and mutations, action plans, custom actions, library functions, form validation, structured errors through `onError`, renderer slots and an element error boundary that keeps the last valid render. The components are render functions (no `.vue` files ship). It depends on the workspace lang-core instead of the published 0.4. See "Migrating" in the README. A new `library` starts a new message: its state resets and its queries run again (react-lang keeps them), so build the library once at module scope.

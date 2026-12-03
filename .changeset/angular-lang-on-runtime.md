---
"@openuidev/angular-lang": minor
---

angular-lang runs on lang-core's renderer runtime (`@openuidev/lang-core/runtime`, lang-core 1.3) and reaches react-lang's feature set: `$state`, queries and mutations, action plans, custom actions, library functions, form validation, structured errors through `(error)`, projected renderer slots and an element error boundary that keeps the last valid render. It renders on the server without calling tools; declared state defaults apply in the browser, as in react-lang. `setDefaultValue` is replaced by `injectSetDefaultValue`; `OpenUiToolProvider` is now `ToolProviderInput` (the old name stays for one minor). It depends on the workspace lang-core instead of the published 0.4. See "Migration from 0.4" in the README. A new `library` starts a new message: its state resets and its queries run again (react-lang keeps them), so build the library once at module scope.

---
"@openuidev/angular-lang": minor
---

angular-lang runs on lang-core's message runtime (`@openuidev/lang-core/runtime`, lang-core 1.3), the same runtime react-lang uses, and reaches react-lang's feature set: `$state`, queries and mutations, action plans, custom actions, library functions, form validation, structured errors through `(error)`, projected renderer slots and an element error boundary that keeps the last valid render. It renders on the server (declared state defaults, no tool calls). `setDefaultValue` is replaced by `injectSetDefaultValue`; `OpenUiToolProvider` is now `ToolProviderInput` (the old name stays for one minor). It depends on the workspace lang-core instead of the published 0.4. See "Migration from 0.4" in the README.

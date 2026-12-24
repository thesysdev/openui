# Changelog

## Unreleased

- `OpenUIQueryState.refresh` (react-lang `useRendererQuery().refresh`): runs every query again, for a
  refresh button. It does nothing while a query is loading, and is null when the program has no `Query`.
- A query that reads another's result waits for it on a refresh, instead of running twice.
- Changing a query's arguments and back before the first answer no longer leaves it loading.

## 1.3.1 (2026-12-09)

- `OpenUIPromptOptions`: rules, examples and flags for the backend's prompt (react-lang
  `PromptOptions`, less `tools`). `openui { promptOptions = "AppPromptOptions" }` names them (a `val`
  in any file of the module or in a top-level object, or a dependency's by its full name), and
  `openuiExportSpec` writes them into the spec file as `openui generate --spec` does. The processor
  finds them at build time: one it cannot export (another type, a function, private, two of the
  same name) is a build error, and a name it cannot find fails `openuiExportSpec`. `with { }`
  changes a copy (`IntelligentUIPromptOptions.with { additionalRules += "..." }`). Not a data class:
  no `copy` or `componentN` to change when a field is added (the class's KDoc says how to add one
  and keep compiled code working).
- Backends that build the prompt from the spec file should read the new `promptOptions` key
  (`const { promptOptions, ...library } = spec`); one that passes the whole file as the library
  ignores it.

## 1.3.0 (2026-12-07)

First release of OpenUI for Kotlin and Jetpack Compose.

- `com.openui:openui-lang`: the OpenUI Lang parser and runtime the renderer runs on, a port of
  `@openuidev/lang-core` 1.3 (Kotlin standard library only).
- `com.openui:openui-compose`: the Compose renderer. `OpenUIView` draws a streaming message with
  react-lang 1.3 behaviour for state, forms, actions, queries and mutations.
- `com.openui:openui-ksp`: typed components, models, actions, functions and tools from annotated
  Kotlin declarations; the exported spec and prompt match react-lang's.
- Gradle plugin `com.openui`: adds the runtime and processor and exports the library spec for the
  backend (`openuiExportSpec`).

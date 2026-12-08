# Changelog

## 1.3.1 (2026-12-09)

- `OpenUIPromptOptions`: rules, examples and flags for the backend's prompt (react-lang
  `PromptOptions`, less `tools`). `openui { promptOptions = "AppPromptOptions" }` names the ones
  declared next to the library, and `openuiExportSpec` writes them into the spec file as
  `openui generate --spec` does.
- `openui { library = ... }` skips a same-named declaration of another type (a library's prompt
  options) instead of failing the build.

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

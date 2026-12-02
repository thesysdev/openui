# Changelog

## 0.0.1 (unreleased)

First release of OpenUI for Kotlin and Jetpack Compose.

- `dev.openui:openui-lang`: the OpenUI Lang parser and headless runtime, a port of
  `@openuidev/lang-core` 1.2 (Kotlin standard library only).
- `dev.openui:openui`: the Compose renderer. `OpenUIView` draws a streaming message with react-lang 1.2
  behaviour for state, forms, actions, queries and mutations.
- `dev.openui:openui-ksp`: typed components, models, actions, functions and tools from annotated
  Kotlin declarations; the exported spec and prompt match react-lang's.
- Gradle plugin `dev.openui`: adds the runtime and processor and exports the library spec for the
  backend (`openuiExportSpec`).

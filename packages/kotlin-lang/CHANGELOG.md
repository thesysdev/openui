# Changelog

## 0.1.0 (unreleased)

First release of OpenUI for Kotlin and Jetpack Compose.

- `com.openui:openui-lang`: the OpenUI Lang parser and headless runtime, a port of
  `@openuidev/lang-core` 1.3 (Kotlin standard library only).
- `com.openui:openui`: the Compose renderer. `OpenUIView` draws a streaming message with react-lang 1.3
  behaviour for state, forms, actions, queries and mutations.
- `com.openui:openui-ksp`: typed components, models, actions, functions and tools from annotated
  Kotlin declarations; the exported spec and prompt match react-lang's.
- Gradle plugin `com.openui`: adds the runtime and processor and exports the library spec for the
  backend (`openuiExportSpec`).

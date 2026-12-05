# Changelog

## 1.3.0 (unreleased)

First release of OpenUI for Kotlin and Jetpack Compose.

- `io.github.thesysdev:openui-lang`: the OpenUI Lang parser and runtime the renderer runs on, a port of
  `@openuidev/lang-core` 1.3 (Kotlin standard library only).
- `io.github.thesysdev:openui-compose`: the Compose renderer. `OpenUIView` draws a streaming message with
  react-lang 1.3 behaviour for state, forms, actions, queries and mutations.
- `io.github.thesysdev:openui-ksp`: typed components, models, actions, functions and tools from annotated
  Kotlin declarations; the exported spec and prompt match react-lang's.
- Gradle plugin `io.github.thesysdev.openui`: adds the runtime and processor and exports the library spec for the
  backend (`openuiExportSpec`).

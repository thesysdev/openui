# Changelog

## 1.3.1 (unreleased)

- `openui-lang`: a plain list of actions in an `ActionExpression` prop, such as
  `Button("Save", [@Set($saved, true), @ToAssistant("Saved")])`, is data the component receives
  as it is, with no error (spec 1.0 `actions/011-action-list-is-data`, as lang-core). It was a
  `type-mismatch` that dropped the prop.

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

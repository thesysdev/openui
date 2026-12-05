# Changelog

## 1.3.0 (unreleased)

First release of OpenUI for Kotlin and Jetpack Compose. It follows the openui-lang spec 1.3 (as
`@openuidev/lang-core` and `@openuidev/react-lang` 1.3 do); fixes ship as 1.3.x patch releases.

- `io.github.thesysdev:openui-lang`: the OpenUI Lang parser and runtime the renderer runs on, a port of
  `@openuidev/lang-core` 1.3 (Kotlin standard library only). Its public API is the value model
  (`OpenUIValue` and its helpers, `OpenUIError`) and `mergeStatements`; the parser itself is internal
  to OpenUI's modules (`@OpenUIInternalApi`).
- `io.github.thesysdev:openui-compose`: the Compose renderer. `OpenUIView` draws a streaming message with
  react-lang 1.3 behaviour for state, forms, actions, queries and mutations.
- `io.github.thesysdev:openui-ksp`: typed components, models, actions, functions and tools from annotated
  Kotlin declarations; the exported spec and prompt match react-lang's.
- Gradle plugin `io.github.thesysdev.openui`: adds the runtime and processor and exports the library spec for the
  backend (`openuiExportSpec`).
- The public API of `openui-lang` and `openui-compose` is recorded in `api/*.api` and checked on every
  build (`apiCheck`).

# Changelog

## Unreleased

- `OpenUIQueryState.refresh` (react-lang `useRendererQuery().refresh`): runs every query again, for a
  refresh button. It does nothing while a query is loading, and is nil when the program has no `Query`.
- A query that reads another's result waits for it on a refresh, instead of running twice.
- Changing a query's arguments and back before the first answer no longer leaves it loading.

## 1.3.1 (2026-12-09)

- `OpenUIPromptOptions`: rules, examples and flags for the backend's prompt (react-lang
  `PromptOptions`, less `tools`). `OpenUI.checkSpec` and `OpenUI.exportSpec` take them as
  `promptOptions:` and write them into the spec file as `openui generate --spec` does, so the
  backend reads `const { promptOptions, ...library } = spec`.

## 1.3.0 (2026-12-07)

First release: OpenUI Lang rendering for SwiftUI, following `@openuidev/react-lang` 1.3.

- `OpenUILang`: the OpenUI Lang parser and headless runtime, a port of `@openuidev/lang-core` 1.3.
- `OpenUI`: `OpenUIView(text, isStreaming:, state:)` with the setup modifiers (`.openUILibrary`,
  `.openUITool`, `.openUITools`, `.onOpenUIAction`, `.onOpenUIError`); the macros
  `@OpenUIComponent`, `@OpenUIModel`, `@OpenUIName`, `@OpenUIBinding`, `@OpenUIAction`,
  `@OpenUIFunction` and `@OpenUITool`; `OpenUIFormField` and `OpenUIForm`; `OpenUIRender`;
  `OpenUILibrary` and `extend`, which stop the app on a wrong definition
  (`OpenUILibrary: <reason>`), with throwing `OpenUILibrary.validated(...)` and
  `validatedExtend(...)`; `OpenUI.exportSpec(_:to:)`, and `OpenUI.checkSpec(_:)`, a unit test that
  keeps a committed spec file in step with the library (`OPENUI_UPDATE_SPEC=1` rewrites it).
- An unknown action step is skipped silently; the rest of the plan runs (react-lang).
- Not in the renderer: a theme, layout or markdown helpers (react-ui's look belongs to a component
  library), a builder API for components, per-prop limits, a command plugin for the spec.

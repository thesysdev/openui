# Changelog

## 1.3.1 (unreleased)

- `OpenUILang`: a plain list of actions in an `ActionExpression` prop, such as
  `Button("Save", [@Set($saved, true), @ToAssistant("Saved")])`, is data the component receives
  as it is, with no error (spec 1.0 `actions/011-action-list-is-data`, as lang-core). It was a
  `type-mismatch` that dropped the prop.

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

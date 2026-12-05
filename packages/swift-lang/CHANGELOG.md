# Changelog

## 1.3.0 (unreleased)

First release: OpenUI Lang rendering for SwiftUI. It follows the openui-lang spec 1.3 (as
`@openuidev/lang-core` and `@openuidev/react-lang` 1.3 do); fixes ship as 1.3.x patch releases.

- `OpenUILang`: the OpenUI Lang parser and headless runtime, a port of `@openuidev/lang-core` 1.3.
- `OpenUI`: `OpenUIView(text, isStreaming:, state:)` with the setup modifiers (`.openUILibrary`,
  `.openUITool`, `.openUITools`, `.onOpenUIAction`, `.onOpenUIError`); the macros
  `@OpenUIComponent`, `@OpenUIModel`, `@OpenUIName`, `@OpenUIBinding`, `@OpenUIAction`,
  `@OpenUIFunction` and `@OpenUITool`; `OpenUIFormField` and `OpenUIForm`; `OpenUIRender`;
  `OpenUILibrary` and `extend`, which stop the app on a wrong definition
  (`OpenUILibrary: <reason>`), with throwing `OpenUILibrary.validated(...)` and
  `validatedExtend(...)`; `OpenUI.exportSpec(_:to:)`.
- An unknown action step is skipped silently; the rest of the plan runs (react-lang).
- Not in the renderer: a theme, layout or markdown helpers (react-ui's look belongs to a component
  library), a builder API for components, per-prop limits, a command plugin for the spec.

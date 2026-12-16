# Changelog

## Unreleased

- `OpenUIApp`, a new product for the main app: `OpenUIView`, the setup modifiers (`.openUILibrary`,
  `.openUITool`, `.openUITools`, `.onOpenUIAction`, `.onOpenUIError`) and the typed action and tool
  handlers moved to it from `OpenUI`. It re-exports `OpenUI`: an app links `OpenUIApp` and writes
  `import OpenUIApp`. `OpenUI` keeps the runtime, the macros, `OpenUILibrary` and the spec export,
  and links into widget extensions.
- `OpenUI`: `OpenUISnapshot(library:source:state:onAction:onError:)` parses and evaluates a source
  synchronously, with queries, fetches and plan tasks off; `OpenUISnapshotView` draws it.
- `OpenUI`: `OpenUIPressDelivery` and `.openUIPressDelivery(_:)`. `.closure` (the default) runs a
  press in the view; `.view { request, label in ... }` lets a snapshot host supply the view for
  each press. `OpenUIPressButton` and `OpenUITrigger.press(_:_:validateForm:itemContext:)` for components.
- `OpenUILang`: `ElementAddress` and `PressRequest`, `Codable` descriptions of a component's
  position and of a press (`encoded`, `PressRequest(encoded:)`).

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

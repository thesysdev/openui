# Changelog

## 1.3.1 (2026-12-09)

- `IntelligentUI.promptOptions`: the TypeScript library's rules and examples, less the clause that
  names HtmlView. Export them with the spec:
  `OpenUI.checkSpec(library, promptOptions: IntelligentUI.promptOptions)`.

## 1.3.0 (2026-12-07)

First release: the Intelligent UI component library for SwiftUI, on the OpenUI runtime
(`packages/swift-lang` 1.3.0). It ships in the repository's root Swift package under the same
`1.3.0` tag as the runtime.

- `OpenUIIntelligentUI`: `IntelligentUI.library`, an `OpenUILibrary` with the 50 components of
  `@openuidev/intelligent-ui-library` that draw natively (Layout, Text, Inputs, Media and data,
  Play, Drawing; root `Col`) and its 59 `@functions`, with the same props, order, descriptions and
  notes. `IntelligentUI.library.specJSON` exports the spec for the backend's prompt.
- `IntelligentUI.environment` fixes the clock, time zone, locale and random source the functions
  read.
- `.intelligentUIMode(.light)` or `.dark` forces a mode; by default the views follow the system.
- iOS 17 and macOS 14 or later.
- Not in this library: YouTube and HtmlView (web views). The other differences from the TypeScript
  library are listed in the README.

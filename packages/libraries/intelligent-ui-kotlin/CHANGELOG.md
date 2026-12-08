# Changelog

## 1.3.1 (2026-12-09)

- `OpenUIPromptOptions.IntelligentUI`: the TypeScript library's rules and examples, less the clause
  that names HtmlView. Declare a copy next to your library and name it in
  `openui { promptOptions = ... }` to export it with the spec.

## 1.3.0 (2026-12-07)

First release of Intelligent UI for Kotlin and Jetpack Compose.

- `com.openui:openui-intelligent-ui`: the Intelligent UI component library
  (`OpenUILibrary.IntelligentUI`) as Compose views for `com.openui:openui-compose` 1.3. An
  Android library (minSdk 26) on Compose foundation only: no Material, no web view.
- The components, functions and theme of `@openuidev/intelligent-ui-library`, with the same exported spec,
  so one backend prompt serves the web and Android.

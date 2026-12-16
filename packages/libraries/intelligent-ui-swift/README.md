# Intelligent UI for SwiftUI

The Intelligent UI component library
([`packages/libraries/intelligent-ui`](../intelligent-ui), `@openuidev/intelligent-ui-library`),
drawn natively with SwiftUI on the OpenUI runtime ([`packages/swift-lang`](../../swift-lang)).

The model sees the same library as on the web, less the two web-view components (YouTube and
HtmlView): 50 components in six groups (Layout, Text, Inputs, Media and data, Play, Drawing) with
root `Col`, and 59 `@functions`, with the same props, order, descriptions and notes. The tests
compare the exported spec with the TypeScript library's; the few places that differ are listed
under [Differences from the TypeScript library](#differences-from-the-typescript-library).

iOS 17 and macOS 14 or later.

## Install

Two products, both in this repository's root package:

- `OpenUIIntelligentUIApp` (the main app): the full `IntelligentUI.library`. It adds the app-only
  components Form, Input, TextArea, Select, DatePicker, Slider, Timer, Flashcard and Celebration.
- `OpenUIIntelligentUI` (widget extensions and the app): the shared components, the functions, the
  theme and `IntelligentUI.sharedLibrary`.

```swift
.package(url: "https://github.com/thesysdev/openui", from: "1.3.0"),
// in the app target:
.product(name: "OpenUIIntelligentUIApp", package: "openui"),
// in a widget extension or another snapshot host:
.product(name: "OpenUIIntelligentUI", package: "openui"),
```

Or depend on this package by path: `.package(path: "packages/libraries/intelligent-ui-swift")`,
with the same product names.

## Use

```swift
import OpenUIIntelligentUIApp

OpenUIView(text, isStreaming: isStreaming)
    .openUILibrary(IntelligentUI.library)
```

`import OpenUIIntelligentUIApp` is enough in the app: it re-exports `OpenUIIntelligentUI` and
`OpenUIApp`, and with it `OpenUI`.

`IntelligentUI.library` is an `OpenUILibrary`: `extend` it to add your own components, functions,
actions or tools. The views follow the system's light or dark setting; force one with
`.intelligentUIMode(.light)` or `.dark`.

Put the view in a vertical `ScrollView`. A long table draws only the rows near the visible part of
the scroll view; outside one it draws every row.

## Widgets and snapshots

A widget extension links `OpenUIIntelligentUI` and `OpenUI`, and draws an `OpenUISnapshot` of
`IntelligentUI.sharedLibrary` (see
[Snapshots and widgets](../../swift-lang/README.md#snapshots-and-widgets)):

```swift
import OpenUI
import OpenUIIntelligentUI

let snapshot = OpenUISnapshot(library: IntelligentUI.sharedLibrary, source: text, state: state)

OpenUISnapshotView(snapshot)
    .environment(\.intelligentTextSelectionEnabled, false)
    .environment(\.intelligentContainerCompositingEnabled, false)
    .contentTransition(.numericText())
    .openUIPressDelivery(delivery)
```

- `IntelligentUI.sharedLibrary` has the components that draw a complete first frame and deliver
  presses through `openUIPressDelivery`. Layout: Col, Row, Box, Grid, Card, Divider, Spacer. Text:
  Title, Text, Caption, Label, Badge, List, ListItem, Markdown, Quote. Inputs: Button, IconButton,
  Pressable, SegmentedControl, Checkbox, RadioGroup. Media and data: Icon, Chart. Drawing: all of
  it. Its root is `Col` and its functions are the full library's. Build the widget's prompt from
  `IntelligentUI.sharedLibrary.specJSON`, not from the full library's spec.
- `delivery` is `.view { press, label in ... }`: return a WidgetKit `Button(intent:)` that carries
  `press.encoded`.
- `intelligentTextSelectionEnabled` (default `true`): set it to `false` in a widget. WidgetKit
  cannot archive the platform views behind text selection.
- `intelligentContainerCompositingEnabled` (default `true`): set it to `false` in a widget. It
  gates the `.compositingGroup()` in container and control clipping. WidgetKit animates between
  timeline entries by matching archived elements, and a compositing group is archived as one
  flattened layer, so content inside it would not animate.
- In a widget, keep segmented controls, chart categories and legends small enough to fit. Widgets
  clip scrollable content and wide Markdown tables, and a legend's Show more button is inert.
  Inline links in Text, Markdown, ListItem and Quote cannot open.

[DynamicWidgetKit](https://github.com/winstondu/DynamicWidgetKit) is a widget host built this way.

## Build the prompt on your backend

The runtime writes no prompt. The backend builds it from the exported spec with lang-core's
`generateSystemPrompt`, as for any OpenUI library. Export the spec with
`IntelligentUI.library.specJSON` (or `OpenUI.exportSpec(IntelligentUI.library, to:)`):

```js
import { generateSystemPrompt } from "@openuidev/lang-core";
const prompt = generateSystemPrompt({ library: spec });           // your own model
const cloud = generateSystemPrompt({ library: spec, cloud: true }); // OpenUI Cloud
```

Use this library's spec, not the TypeScript package's, which offers YouTube and HtmlView. This
library holds no prompt options: take the TypeScript library's `promptOptions` and drop the clause
that names HtmlView.

## Function environment

`@Now`, `@Today` and the date functions read a clock and a time zone, and `@Random`, `@Pick` and
`@Shuffle` a random source. They come from `IntelligentUI.environment` (a `FunctionEnvironment`
with `clock`, `timeZone` and `random`), the system's by default. Set it to fix them in tests,
previews or a replay:

```swift
IntelligentUI.environment = .init(clock: { fixedDate }, timeZone: TimeZone(identifier: "UTC")!, random: { 0.5 })
```

The functions follow the TypeScript library's JavaScript behaviour: number text, Intl's en-US
output, `Date` parsing and calendar rules.

## Icons

Icon and Badge draw the Lucide icon set (lucide-react 0.562.0), bundled as
`Sources/OpenUIIntelligentUI/Lucide/catalog.json`. Lucide is under the ISC licence, with MIT for
the portions derived from Feather; the licence text ships beside the catalog in
`Lucide/LICENSE.txt`.

## Tests

Run `swift test` in this folder (macOS). `scripts/check.sh` is the whole check: it builds with
`OIU_STRICT=1`, which makes any compiler warning in this package an error, then runs every test.

- `SpecParityTests` compares the whole spec with the TypeScript library's
  (`Fixtures/expected-spec.json`, written by `Fixtures/reference.mjs`).
- `ExamplesTests` draws the 66 example programs in `Fixtures/Examples`, which together use all 50
  components.
- `FunctionReplayTests` replays recorded calls of the TypeScript library's functions and compares
  the results.
- `PerformanceTests` streams large answers chunk by chunk and fails when a chunk exceeds its
  budget.
- `SourceRulesTests` reads the library's own source and fails on patterns the library keeps out
  (for example `@unchecked Sendable`, force unwraps, `AnyView`), naming the file, the line and what
  to write instead.

## Differences from the TypeScript library

In the source and tests, "upstream" means the TypeScript library in `packages/libraries/intelligent-ui`.

What the model sees:

- YouTube and HtmlView are left out: this library ships no web views. `Fixtures/reference.mjs`
  removes them from the reference spec before writing `expected-spec.json`.
- Each spec `$defs` entry carries an `id`. The prompt never reads it.
- Popover's description shows its example trigger as a one-item list, `[Icon("info", "sm")]`,
  because a lone component is not a slot here (see below).
- Chart's `data` and `@Pivot`'s result are `any[]` instead of `Record<string, string | number>[]`.
  The order of a row's keys decides the default category and series, and the runtime's record
  type is a Swift dictionary, which does not keep it. The rows are read as written.

`SpecParityTests` checks each of these exactly, on both sides, and that nothing else differs.

What the app draws:

- A slot (Text's `text`, Popover's `trigger` and `content`, Flashcard's faces) takes a text, a
  list, or a number or boolean. A lone component, `Popover(Icon("info", "sm"), "Details")`, is a
  `type-mismatch` and draws nothing: write `[Icon("info", "sm")]`.
- An option of Select, SegmentedControl and RadioGroup is a text (or a number, read as its text) or
  an object with a string `value` and `label`. An object with only a label, or with a number for
  its value, is dropped.
- A function's argument of the wrong type gives null and the runtime reports it
  (`@Pad: field "/value" expects string | number but got boolean`); the TypeScript library passes
  some such values through (`@Pad(true, 6)` is "00true").
- A tapped Link or Markdown link opens nothing by itself: it arrives at the app's
  `.onOpenUIAction` as `.openURL(url, _)` (http and https only), and the app opens it, for example
  with SwiftUI's `openURL`.
- Light or dark follows the system by default; the TypeScript library draws light when no mode is
  set.
- Text uses the system font, and the system's monospaced font for code.
- Math shows the TeX source in the monospaced font; it is not typeset.
- Chart has the same six types and the TypeScript charts' look: round axis ticks, dashed grid
  lines, and a tooltip card beside the pointer (a tap shows it on iOS). Swift Charts lays out the
  axes; a chart with more categories than fit scrolls sideways instead of showing paging buttons.
- Image loads http(s) URLs and `data:` URIs through an ephemeral session under a shared photo
  budget (`.intelligentPhotoBudget()` gives a subtree its own). SVG photos are not decoded and show
  the empty state.
- Popover, Select and DatePicker open SwiftUI popovers, never sheets.
- A Checkbox with `{required: true}` does not block a Form's send while unticked: the runtime's
  `required` rule counts `false` as a value, and a field cannot yet give the rule another value to
  check. The TypeScript library reports an unticked box as empty.
- Celebration's confetti is an overlay hosted by the program's root container (a Col, Row, Box or
  Card), and shows nothing under Reduce Motion.

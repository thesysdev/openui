# Intelligent UI for SwiftUI

Upstream's Intelligent UI component library
([`packages/libraries/intelligent-ui`](../intelligent-ui), `@openuidev/intelligent-ui-library`),
drawn natively with SwiftUI on the OpenUI runtime ([`packages/swift-lang`](../../swift-lang)).

The model sees the same library less two components, YouTube and HtmlView (see
[Differences from upstream](#differences-from-upstream)): 50 components in the same six groups
(Layout, Text, Inputs, Media and data, Play, Drawing) with root `Col`, the same props in the same
order, the same descriptions and notes, and the same 59 `@functions`. The tests check that the
exported spec equals upstream's with those two taken out, and that lang-core's prompt for it equals
upstream's, so adjusted, byte for byte, except the three places the runtime's typed API prints
another type or needs another example (see [Differences from upstream](#differences-from-upstream)).

iOS 17 and macOS 14 or later.

## Install

From this repository's root package, add the `OpenUIIntelligentUI` product:

```swift
.package(url: "https://github.com/thesysdev/openui", branch: "main"),
// in the target:
.product(name: "OpenUIIntelligentUI", package: "openui"),
```

Or depend on this package by path: `.package(path: "packages/libraries/intelligent-ui-swift")`,
with the same product name.

## Use

```swift
import OpenUI
import OpenUIIntelligentUI

OpenUIView(text, isStreaming: isStreaming)
    .openUILibrary(IntelligentUI.library)
```

`IntelligentUI.library` is an `OpenUILibrary`: `extend` it to add your own components, functions,
actions or tools. The views follow the system's light or dark setting; force one with
`.intelligentUIMode(.light)` or `.dark`.

## Build the prompt on your backend

The runtime writes no prompt; the backend builds it with lang-core, as for any OpenUI library.

1. Export the spec: `IntelligentUI.library.specJSON` (or `OpenUI.exportSpec(IntelligentUI.library,
   to:)`).
2. Pass upstream's prompt options. `IntelligentUI.promptOptions` holds them as Swift data
   (`bindings: true`, the 19 `additionalRules`, the 3 `examples`), and
   `IntelligentUI.promptOptionsJSON` gives them in lang-core's `PromptOptions` shape:

   ```js
   import { generateSystemPrompt } from "@openuidev/lang-core";
   const prompt = generateSystemPrompt({ library: spec, promptOptions });
   ```

Use this library's spec and options, not upstream's JS package: upstream's spec and prompt offer
YouTube and HtmlView, which this library does not draw.

## Function environment

`@Now`, `@Today` and the date functions read a clock and a time zone, and `@Random`, `@Pick` and
`@Shuffle` a random source. They come from `IntelligentUI.environment` (a `FunctionEnvironment`
with `clock`, `timeZone` and `random`), the system's by default. Set it to fix them in tests,
previews or a replay:

```swift
IntelligentUI.environment = .init(clock: { fixedDate }, timeZone: TimeZone(identifier: "UTC")!, random: { 0.5 })
```

The functions follow upstream's JavaScript (number text, Intl's en-US output, `Date` parsing and
calendar rules); `Tests/OpenUIIntelligentUITests/FunctionReplayTests.swift` replays upstream's
results.

## Icons

Icon and Badge draw the Lucide icon set (lucide-react 0.562.0, the version upstream loads), bundled
as `Sources/OpenUIIntelligentUI/Lucide/catalog.json` under the ISC licence. See
[THIRD_PARTY.md](THIRD_PARTY.md).

## Tests

`swift test` in this folder. `SpecParityTests` compares the whole spec with upstream's
(`Tests/OpenUIIntelligentUITests/Fixtures/expected-spec.json`, written by `Fixtures/reference.mjs`);
`PromptTests` runs lang-core's `generateSystemPrompt` with node and this repository's built
`packages/react-lang` (skipped when either is missing); `ExamplesTests` draws the 66 example
programs in `Fixtures/Examples` (the gallery's and one for each input it had none for), which
together use all 50 components.

`scripts/check.sh` is the whole check, as CI or a reviewer runs it: it builds with `OIU_STRICT=1`,
which makes any compiler warning in this package an error, then runs every test.
`SourceRulesTests` reads the library's own source and fails on a pattern the library keeps out
(`@unchecked Sendable`, `nonisolated(unsafe)`, locks by hand, force unwraps, `try!`, a component
compared by its name as a string, `AnyView`, a new `GeometryReader`), naming the file, the line and
what to write instead. A justified exception goes in that rule's `allowed` list in
`SourceRulesTests.swift`. `ReviewFixTests` holds one check for each bug a code review found.

## Differences from upstream

What the model sees:

- The library leaves out upstream's two web-view components, YouTube and HtmlView, by the
  maintainer's decision. `Fixtures/reference.mjs` removes them from upstream's spec (`components`,
  the "Media and data" and "Drawing" groups, and the schema's `properties`, `required` and `$defs`)
  before writing `expected-spec.json`.
- The prompt option rule "Pick the medium that shows the idea: ..." ends "...Flashcard and
  Celebration for learning and games." Upstream's adds "; HtmlView only for a game or animation
  that needs a loop." `reference.mjs` makes the same edit before writing `expected-prompt.txt`.
- Each spec `$defs` entry carries an `id` (react-lang's zod 4 writes one; the reference does not).
  The prompt never reads it.

The runtime's typed API makes three more, each in the spec and in the prompt. The fixtures stay
upstream's; `SpecParityTests` and `PromptTests` check each one exactly, on both sides
(`UpstreamDifferences` in `SpecParityTests.swift`), and that nothing else differs:

- Popover's description ends "...details behind an `[Icon("info", "sm")]`." where upstream's has
  `Icon("info", "sm")`: a lone component is not a slot here (see below), so the example is a
  one-item list. (`components.Popover.description`, `schema.$defs.Popover.description`.)
- Chart's `data` is `any[]` where upstream's is `Record<string, string | number>[]`
  (`components.Chart.signature`, `schema.$defs.Chart.properties.data`). The order of a row's keys
  decides the default category and series; the runtime's record type is a Swift dictionary, which
  loses it, and a prop type cannot be written by hand. Chart reads the rows as written.
- `@Pivot` returns `any[]` where upstream's returns `Record<string, string | number>[]`
  (`functions.Pivot.signature`, `schema.functions.Pivot.returns`), for the same reason: a row keeps
  JavaScript's key order ("key", then the columns).

What the app draws:

- A slot (Text's `text`, Popover's `trigger` and `content`, Flashcard's faces, printed
  `string | Node[]`) takes a text, a list, or a number or boolean (drawn as its text). A lone
  component, `Popover(Icon("info", "sm"), "Details")`, which upstream's `renderSlot` draws, is a
  `type-mismatch` here and the component draws nothing: write `[Icon("info", "sm")]`. The gallery's
  Popover-1 has such a trigger and reports it.
- An option of Select, SegmentedControl and RadioGroup is a text (or a number, read as its text) or
  an object with a string `value` and `label`. Upstream's `toOption` also takes an object with only
  a label, or with a number for its value; those options are dropped here.
- A function's argument of the wrong type gives null, as upstream's mostly does, and the runtime
  reports it in its own words (`@Pad: field "/value" expects string | number but got boolean`);
  upstream passes some such values through (`@Pad(true, 6)` is "00true"). A number or boolean is
  read as text only in a component's prop, not in a function's argument.
  `FunctionReplayTests` counts these evaluations by reason.
- A tapped Link or Markdown link opens nothing by itself: it arrives at the app's
  `.onOpenUIAction` as `.openURL(url, _)` (http and https only), and the app opens it, for example
  with SwiftUI's `openURL`. Upstream opens a new tab.
- Light or dark follows the system by default; upstream draws light when no mode is set.
- The system font replaces Inter (its OFL licence is not approved here); monospaced text uses the
  system's monospaced font.
- Math shows the TeX source in the monospaced font; upstream typesets it with KaTeX.
- Table borrows the Markdown table's look, because react-components' table styles were not archived
  with the pinned library.
- Chart draws with Swift Charts and has exactly upstream's six types; openui-rs's radar and radial
  additions are not included (the gallery's Chart-8 and Chart-9 report a type mismatch).
- Image loads http(s) URLs and data: URIs through an ephemeral session under a shared photo budget
  (`.intelligentPhotoBudget()` gives a subtree its own). SVG photos are not decoded and show the
  empty state.
- Popover, Select and DatePicker open SwiftUI popovers, never sheets.
- Celebration's confetti is an overlay hosted by the program's root container (a Col, Row, Box or
  Card), and shows nothing under Reduce Motion, as upstream hides it.

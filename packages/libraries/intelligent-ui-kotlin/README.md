# Intelligent UI for Jetpack Compose

Upstream's Intelligent UI library (`@openuidev/intelligent-ui-library`, React) as Compose views, on
OpenUI for Kotlin (`packages/kotlin-lang`). The model sees the same library as upstream's, apart from
two components left out on purpose (YouTube and HtmlView, which need a web view): 50 components in the
same six groups with root `Col`, the same props in the same order, the same descriptions and notes,
and the same 59 `@functions`. `SpecParityTest` checks that `OpenUILibrary.IntelligentUI.specJson`
equals upstream's spec with those two taken out (`fixtures/expected-spec.json`), with no other
difference.

It uses Compose runtime, ui and foundation only: no Material, no web view, no other dependency. The
same library exists for SwiftUI (`packages/libraries/intelligent-ui-swift`).

## Install

Not published to a remote repository yet. It is an Android library (minSdk 26), packaged as the
runtime packages its own artifacts: the same coordinates (group `com.openui`, the runtime's
version), the same POM, sources and javadoc jars. Until it is published, include it as a build and
depend on it next to the `com.openui` Gradle plugin, which adds the runtime and its
processor.

```kotlin
// settings.gradle.kts
includeBuild("../openui/packages/libraries/intelligent-ui-kotlin")   // the path to this folder

// app/build.gradle.kts
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.openui") version "1.3.1"
}
dependencies {
    implementation("com.openui:openui-intelligent-ui:1.3.1")
}
```

Images load over the network, so the app needs the `INTERNET` permission.

The runtime's README (`packages/kotlin-lang/README.md`) lists the plugin's setup and the supported
Kotlin, Compose, Gradle and Android Gradle plugin versions.

## Use

```kotlin
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalUriHandler
import com.openui.compose.OpenUIActionEvent
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUIView
import com.openui.intelligentui.IntelligentUI
import com.openui.intelligentui.IntelligentUITheme

@Composable
fun AssistantMessage(text: String, streaming: Boolean, send: (message: String, formState: String?) -> Unit) {
    val uriHandler = LocalUriHandler.current
    IntelligentUITheme {                         // optional: follows the system's light or dark mode
        OpenUIView(text, streaming, OpenUILibrary.IntelligentUI, onAction = { action ->
            when (action) {
                // A press is the next user turn. A form's values are in formState, not in the message:
                // send them with it, or the model never sees what the user filled in.
                is OpenUIActionEvent.ContinueConversation -> send(action.message, action.formState?.toJson())
                // The renderer does not open a URL itself: the app does.
                is OpenUIActionEvent.OpenUrl -> runCatching { uriHandler.openUri(action.url) }
                is OpenUIActionEvent.Custom -> Unit   // your own @OpenUIAction types
            }
        })
    }
}
```

`onAction` gets every press. Handle all three kinds: `humanFriendlyMessage` alone is empty for an
`OpenUrl` and carries no form values.

`OpenUILibrary.IntelligentUI` is an `OpenUILibrary`: `extend` it to add your own components and
functions. Without an `IntelligentUITheme` the views follow the system's mode by themselves;
`IntelligentUITheme(darkTheme = true)` forces one, and `IntelligentUITheme(theme = IntelligentTheme.Light.copy(...))`
sets your own colours, type, radii and spacing. Read the theme in your own components with
`IntelligentUITheme.colors`, `.typography`, `.radii` and `.spacing`.

### Your own components beside the library's

Every component is a public composable (`OIUButton`, `OIUCard`, ...) with a generated handle
(`OIUButtonComponent`). Take a handle as a parameter to say which component a slot accepts, and call
a composable directly when your own component wants the library's look:

```kotlin
/** A receipt with one action. */
@OpenUIComponent
@Composable
fun Receipt(title: String, total: String, action: OIUButtonComponent? = null, modifier: Modifier = Modifier) {
    Column(modifier) {
        OIUBadge("Receipt")          // drawn as the library draws a Badge
        BasicText("$title  $total")
        action?.invoke()             // the Button the model put there
    }
}

val AppLibrary = OpenUILibrary.IntelligentUI.extend(AppOpenUI)
```

The model then sees `Receipt(title: string, total: string, action?: Button)`.

### Images through your HTTP client

Image fetches with `java.net` by default. To load through your app's client (its cache, headers and
certificates), provide a loader; the library decodes and scales what it returns:

```kotlin
CompositionLocalProvider(LocalIntelligentUIImageLoader provides IntelligentUIImageLoader { url -> myClient.bytes(url) }) {
    OpenUIView(...)
}
```

### State a view keeps

What a reader does inside a view (a Flashcard turned over, a chart series switched off, a running
Timer, a number half typed) is saved with `rememberSaveable`: it survives a rotation and a scroll out
of a lazy list and back. Field values live in the runtime's state: keep them across process death
with `rememberOpenUIState(saved)` and `onStateUpdate`, as the runtime's README shows.

## Export the spec for your backend

The library exports its spec with its prompt options, `IntelligentUIPromptOptions` (the
TypeScript library's rules and examples, less the clause that names HtmlView). The backend builds the
prompt from both with lang-core's `generateSystemPrompt` (see the runtime's README, "Export the spec +
backend").

```sh
./gradlew :openui-intelligent-ui:openuiExportSpec     # writes openui-intelligent-ui/build/openui/openui-spec.json
```

`-Popenui.specFile=...` sets the path. The Android module has the same task and writes the same
file. In code the same JSON is `OpenUILibrary.IntelligentUI.specJson`. An app that extends the
library exports its own: `val AppLibrary = OpenUILibrary.IntelligentUI.extend(...)` with
`openui { library = "AppLibrary" }`, then `./gradlew :app:openuiExportSpec`. To export the prompt options
with it, name them in the same block: the library's own by their full name, or your own `val` (in any
file of the module) that adds to them:

```kotlin
// build.gradle.kts: openui { library = "AppLibrary"; promptOptions = "com.openui.intelligentui.IntelligentUIPromptOptions" }

// Or with your own rules:
val AppPromptOptions = IntelligentUIPromptOptions.with { additionalRules += "Never make up orders." }
// build.gradle.kts: openui { library = "AppLibrary"; promptOptions = "AppPromptOptions" }
```

Use this spec, not upstream's JS package, which offers YouTube and HtmlView.

## Components

| Group | Components |
| --- | --- |
| Layout | Col, Row, Box, Grid, Card, Carousel, Popover, Divider, Spacer |
| Text | Title, Text, Caption, Label, Badge, Link, List, ListItem, Markdown, Quote, Code, Math |
| Inputs | Button, IconButton, Pressable, Input, TextArea, Select, SegmentedControl, Slider, Checkbox, RadioGroup, DatePicker, Timer, Form |
| Media and data | Image, Icon, Table, Chart |
| Play | Flashcard, Celebration |
| Drawing | Svg, G, Circle, Ellipse, Rect, Line, Path, Polyline, Polygon, SvgText |

## Functions

| Group | Functions |
| --- | --- |
| Lists | Append, Prepend, Concat, Remove, RemoveAt, Update, Toggle, Includes, Find, IndexOf, Take, Slice, Unique, Reverse, Range, Pick, Shuffle, Flatten, Chunk |
| Numbers | Pow, Sqrt, Random, Clamp, Percent, Lerp, Allocate, Payment, Convert |
| Text | Format, Join, Plural, Pad, Upper, Lower, Trim, Capitalize, Split, Replace, Duration, Default |
| Colors | MixColor |
| Dates | Now, Today, FormatDate, AddDays, AddMonths, DaysBetween, MonthsBetween, StartOf |
| Data | GroupBy, Pivot, Top, Between, Bucket, Cumulative, MovingAvg, Change, Histogram, Stats |

They follow upstream's JavaScript: number text, Intl's en-US output whatever the device's locale,
`Date` parsing, and a bad argument making a call null. `@Now`, `@Today` and the dates read the
system clock and time zone, `@Random`, `@Pick` and `@Shuffle` `Math.random()`.

## Differences from upstream

What the model sees:

- YouTube and HtmlView are left out (they need a web view), from the components, the "Media and
  data" and "Drawing" groups and the schema.
- Each schema `$defs` entry carries an `id`, which the runtime writes and the prompt never reads.
  Nothing else differs from upstream's spec.

What the app draws:

- A slot (Text's `text`, Popover's `trigger` and `content`, Flashcard's faces, printed
  `string | Node[]`) takes a text or a list. A lone component, `Popover(Icon("info", "sm"), "Details")`,
  which upstream's `renderSlot` draws, is a `type-mismatch` in the runtime and that Popover draws
  nothing: write `[Icon("info", "sm")]`. The gallery's Popover-1 has such a trigger and reports it.
- An option of Select, SegmentedControl and RadioGroup is a text or an object with a string `value`
  and `label`; upstream's `toOption` also takes an object with only a label, or a number value, which
  the typed union drops.
- Checkbox's `required` fails only a box never ticked nor given a value: the runtime's field counts
  `false` as a value, where upstream validates `checked || ""`.
- An emptied number Input stores null through its `$variable`; given a literal value, the field keeps
  its last number (the runtime's field cannot hold null for a required binding).
- Celebration fires on its condition turning true after the message settled; the runtime exposes no
  message-wide input observer, so a state change from outside the message can fire it too.
- Links (Link, inline Markdown, a link in a Text) open through Compose's `LocalUriHandler`, absolute
  http and https URLs only; upstream opens a new tab.
- Light or dark follows the system by default; upstream draws light when no mode is set.
- Upstream's web font Inter is not bundled (its OFL licence is not approved here): the platform's
  default font stands in, and `FontFamily.Monospace` for code. Colours are clamped to sRGB. Title's
  smaller sizes under a 640px viewport are not applied.
- Math shows the TeX source in the monospaced style; upstream typesets it with KaTeX.
- Image loads http(s) URLs (with `java.net`, at most 4 MB in 5 s, or with the loader you provide)
  and `data:` URIs. A photo is decoded to at most 2 megapixels, a larger one scaled down as it is
  read, and kept in one cache for the app (16 photos, 16 megapixels). It shows the empty state for
  anything else, an SVG photo included.
- Chart draws with Compose's Canvas and has exactly upstream's six types: the gallery's Chart-8 and
  Chart-9 (radar and radial, openui-rs's additions) report a type mismatch, as upstream.
- Popover, Select and DatePicker open Compose `Popup`s.
- A row whose buttons leave its text less than a word's width breaks into lines; upstream's CSS lets
  such a row overflow. A chart's x axis shows every second or third label when they do not fit, and
  never cuts one short. A field is at least 40dp tall and grows with the system font size.
- A Text clamped with `maxLines` ends in an ellipsis; a Text mixing words and components lays the
  words out with the components in placeholders, with the inline marks, and its links open on a tap.

Known runtime bug (kotlin-lang, still there in 1.3.0): `OpenUIValueContent`
finds a child's view by the identity of the component value, while a component's typed props can
keep an older, equal value once a streamed message is parsed again. The library guards every
container against it (children redraw only for other values; its own composition locals and text
style are dynamic), but content drawn for the first time after streaming ended is not covered: a
Popover that streamed in opens with the components of its panel missing. `StreamingTest` describes
the cause and holds the reproduction (`@Ignore` until the runtime is fixed).

## Develop

```sh
./gradlew build                                       # compile, the tests, lint and the public API check
./gradlew :openui-intelligent-ui:testDebugUnitTest    # the tests alone
./gradlew apiDump                                     # after an intended change to the public API
```

`build` is what CI runs (`.github/workflows/intelligent-ui-kotlin.yml`). The public API is recorded in
`openui-intelligent-ui/api/openui-intelligent-ui.api`: `apiCheck` (part of `build`) fails on a change the
file does not show, so commit the new dump with the change.

The build needs the Android SDK (`ANDROID_HOME`, or `sdk.dir` in `local.properties` here and in
`packages/kotlin-lang`). The tests run on the JVM with Robolectric, with no device: they render
through `OpenUIView` in a `RenderScene` (`RenderScene.kt`, `RenderHarness.kt`), which composes, lays
out, sends keys and presses, and reads semantics and pixels. They are `SpecParityTest` (the spec),
`GalleryTest` (every program of `fixtures/Examples`, shown whole and streamed), `StreamingTest`, and
each group's own tests. `-Poiu.shots=<folder>` also draws every example to a PNG, light and dark. If
KSP reports "Number of loaded files in snapshots differs", run `./gradlew :openui-intelligent-ui:clean`
first.

Publish it as kotlin-lang publishes its own (publish the runtime and the plugin from
`packages/kotlin-lang` first):

```sh
./gradlew publishToMavenLocal
./gradlew publishAllToLocalRepository -Popenui.localRepo=/path/to/repo
```

The Android artifact has no tests of its own yet: it was checked by hand on an API 36 emulator, where all 66 example
programs open and the inputs, pickers and images work. It compiles against SDK 37.0, where the
runtime's README names 37.2.

Screenshots of every example program, light and dark, 800dp wide at scale 2:

```sh
./gradlew :openui-intelligent-ui:test --tests '*ScreenshotTool*' -Poiu.shots=/path/to/folder
```

## Third-party material

The Lucide icon artwork (ISC, with MIT for the parts from Feather) ships in the library's resources;
see [openui-intelligent-ui/THIRD_PARTY.md](openui-intelligent-ui/THIRD_PARTY.md).

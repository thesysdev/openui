# OpenUI for Kotlin and Jetpack Compose 1.3.0

Render OpenUI Lang, the compact UI language an LLM streams, as native Compose views. Text renders while the model
writes; buttons, forms, state, queries and mutations behave as in `@openuidev/react-lang` 1.3 with `react-ui`.

| Artifact | What |
| --- | --- |
| `com.openui:openui-lang` | parser and headless runtime (`com.openui.lang`), a port of `@openuidev/lang-core` 1.3; Kotlin stdlib only |
| `com.openui:openui` | the Compose runtime: rendering, state, queries, actions, forms, the component API |
| `com.openui:openui-ksp`, plugin `com.openui` | the KSP processor (build time only); the plugin adds runtime and processor, registers `openuiExportSpec` |

`openui` ships no components and no theme: an app registers its own components (or a component library's), and
each library owns its look.

## Install

The libraries and the plugin are on Maven Central (group `com.openui`). Resolve the plugin from it:

```kotlin
// settings.gradle.kts
pluginManagement {
    repositories {
        gradlePluginPortal()
        mavenCentral()
        google()
    }
}
dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
    }
}
```

To build from source instead (with the Android SDK: `ANDROID_HOME` or `local.properties`): `./gradlew publishToMavenLocal`
in `packages/kotlin-lang` (or `publishAllToLocalRepository -Popenui.localRepo=/path/to/folder`), and add `mavenLocal()`
to both repository lists.

```kotlin
// build.gradle.kts (root)
plugins {
    id("com.android.application") version "9.5.3" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.21" apply false
}
```

```kotlin
// app/build.gradle.kts
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")   // required; the build says so when it is missing
    id("com.openui") version "1.3.0"            // adds com.openui:openui, KSP and openui-ksp
}
openui { library = "ChatLibrary" }              // your library val; openuiExportSpec writes it
```

The plugin is for Android app and library modules (`com.openui:openui` is an Android library); applied to any
other module, the build fails saying so. Add no KSP plugin line, `com.openui:openui` or `openui-ksp`: the plugin adds
them at its version. Supported versions
(only these): Gradle 9.8.2 (JDK 17+), Kotlin and the Compose compiler 2.4.21, Android Gradle plugin 9.5.3, KSP
2.3.14 (from the plugin; a newer one your build applies wins), AndroidX Compose 1.12.1+ (
tested with BOM 2026.09.00, Compose 1.12.1, at compileSdk 37 and BOM 2026.12.00, Compose 1.13.1, which requires compileSdk
37.1: `compileSdk { version = release(37) { minorApiLevel = 1 } }`), minSdk 26, Java 17 bytecode. Without the plugin: KSP 2.3.14, `implementation("com.openui:openui")`,
`ksp("com.openui:openui-ksp")`, `ksp("org.jetbrains.kotlin:kotlin-compiler-embeddable:<your Kotlin>")`, KSP options
`openui.library` and `openui.moduleName` (without it no module object).

## Quick start

```kotlin
import androidx.compose.foundation.clickable
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import com.openui.annotations.OpenUIComponent
import com.openui.compose.OpenUIActionEvent
import com.openui.compose.OpenUIActionPlan
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUIView
import com.openui.compose.rememberOpenUIState

/** A flight the user can book. */
@OpenUIComponent @Composable
fun FlightCard(from: String, to: String, onBook: OpenUIActionPlan? = null, modifier: Modifier = Modifier) {
    BasicText("$from to $to", modifier.clickable(enabled = onBook != null) { onBook?.invoke() })
}
val ChatLibrary = OpenUILibrary(root = FlightCardComponent, components = listOf(FlightCardComponent))   // generated
@Composable
fun FirstRender() = OpenUIView("root = FlightCard(\"LHR\", \"CDG\")", false, ChatLibrary)   // no backend yet
// Your chat's own message and view model; minimal stand-ins:
data class ChatMessage(val id: String, val source: String, val isStreaming: Boolean, val savedState: String?)
interface ChatViewModel { fun send(text: String, context: String?, formState: String?); fun saveState(id: String, state: String) }
@Composable
fun AssistantMessage(message: ChatMessage, vm: ChatViewModel) {
    val state = rememberOpenUIState(message.savedState)
    val uriHandler = LocalUriHandler.current
    OpenUIView(message.source, message.isStreaming, ChatLibrary, state = state,
        onAction = { event ->
            when (event) {   // a press is the next user turn: its message, context and form state
                is OpenUIActionEvent.ContinueConversation -> vm.send(event.message, event.context?.toJson(),
                    event.formState?.takeIf { it.keys.isNotEmpty() }?.toJson())
                is OpenUIActionEvent.OpenUrl -> uriHandler.openUri(event.url)
                is OpenUIActionEvent.Custom -> Unit
            }
        },
        onStateUpdate = { vm.saveState(message.id, state.toJson()) })
}
@Composable
fun Chat(messages: List<ChatMessage>, vm: ChatViewModel) = LazyColumn {
    items(messages, key = { it.id }) { AssistantMessage(it, vm) }
}
```

Key the list by message id: an unkeyed list gives a message's slot to the next one, and the new message
inherits its state and results.

One assistant message is one `OpenUIView`. The model writes statements (`root = FlightCard(from, "CDG",
Action([@ToAssistant("Book it")]))`, `from = "LHR"`); `root` is drawn, a name may be used before its statement
arrives, props are positional in parameter order, trailing optional ones may be left out, and `null` skips one. An
app usually adds its components to a component library's (`baseLibrary.extend(components = ...)`).

## The four kinds (components, actions, functions, tools)

You annotate a declaration; openui-ksp generates one value for it, which you register and use.

| You write | Generated | The model writes |
| --- | --- | --- |
| `@OpenUIComponent @Composable fun FlightCard(...)` | `FlightCardComponent` | `FlightCard("LHR", ...)` |
| `@OpenUIAction data class CopyToClipboard(val text: String)` | `CopyToClipboardAction` | `Action([@CopyToClipboard("x")])` |
| `@OpenUIFunction fun formatPrice(...): String` | `FormatPriceFunction` | `@FormatPrice(9.5, "EUR")` |
| `@OpenUITool data class GetWeather(...) : OpenUITool.Returns<Weather>` | `GetWeatherTool` | `Query("get_weather", {...}, {...})` |
| `@OpenUIModel data class Series(...)`: data a parent reads | `SeriesModel` | `Series("a", [1])` |
| the Gradle module `:app` | `AppOpenUI`: all of the above, source order | |

- Register generated values only (`::FlightCard`, `Series::class` are rejected): no reflection, no runtime lookup,
  no R8 keep rules. Names are red in the IDE until the first build. A processor error points at the declaration or
  parameter with its fix and fails the build (its `<Name>Component` handle is still generated). Read the first
  error: the ones after it are usually "Unresolved reference" follow-ons of the same cause.
- Each is generated in its declaration's package with its visibility. The module object goes in the longest package
  prefix all declarations share (`openui.generated` if none), so a declaration in another package can move it. It
  is named from the Gradle path (`:feature:flights` is `FeatureFlightsOpenUI`) or `openui { moduleName = "Flights" }`. The plugin
  runs the processor on main and unit-test sources; the test one is `AppTestOpenUI`. Annotations are in `com.openui.annotations`, the rest in
  `com.openui.compose`. A component library's default library is an extension property on `OpenUILibrary`'s
  companion (`OpenUILibrary.Standard`).

## Components and props

Parameters, in order, are the props. The KDoc summary (to the first blank line, `- ` or `@` tag) describes the
component, `@param x text` the prop. `modifier: Modifier` is the only non-prop parameter; any other parameter OpenUI
cannot fill is a build error (read services in the body).

| Kotlin | The model sees |
| --- | --- |
| `String`, `Boolean`, `Double`, `Int`, `Long`, `Float` | `string`, `boolean`, `number` (`Int` is 32-bit; `2.6` reads `3` with a `type-mismatch` warning) |
| `x: T = <constant>`, `x: T?` | `x?: T` (with schema `default`) |
| ``enum class Cabin { economy, `premium-economy` }``; an Int enum `Low(1)` | `"economy" \| "premium-economy"`; `1 \| 2` |
| `List<T>`, `Map<String, T>` (also `ImmutableList`, `ImmutableMap`); `List<Double?>` | `T[]`, `Record<string, T>`; `number[]` with null gaps |
| plain `data class Column(val key: String, val label: String? = null)` | `{key: string, label?: string}` |
| `RatingComponent`, `List<RatingComponent>`, `List<Series>` | `Rating`, `Rating[]`, `Series[]` |
| `OpenUIChildren`, `OpenUIChild?`, `OpenUIValue` | `any[]`, `any`, `any` |
| a sealed interface | a union, cases in declaration order |
| `OpenUIActionPlan? = null`, `OpenUIBinding<Int>`, `OpenUIRules? = null` | `ActionExpression`, `$binding<number>`, a rules object |

- Any other type (`Date`, `Color`, `Pair`, `Set`, a lambda) is a build error naming the replacement.
- Defaults are constants: literals (no templates), `true`/`false`, `null`, enum entries, `listOf`/`emptyList()` of
  scalars or enums, `emptyList()` of components or models, `emptyMap()`/`mapOf()`; otherwise `= null` and default in
  the body. A non-null defaulted prop is required in the schema and filled when absent.
- A component whose required prop is missing or `null` is dropped. One whose required prop is a `$variable` or query
  result without a value yet draws nothing until it arrives, and a parent reading it gets no handle for it meanwhile
  (`child.component(X)` is null; a typed list leaves it out).
- Types are checked when the message is parsed (`type-mismatch`, as react-lang); a runtime value of the wrong type
  (`$var`, query result) is not reported. A required prop then has no value, an optional one its default; a number
  or boolean given to a `String` prop, or to a union prop with a `String` case, is its text, JavaScript `String(x)`
  (`42` -> `"42"`, `true` -> `"true"`). Function, action and tool arguments are not converted.
- `XComponent` is the handle: props as typed fields, `invoke()` draws it, the companion is the definition. A child
  joins its parent once its required props arrived. Equal props give equal handles, so composables skip;
  recomposition is per node. Do not mutate a list after passing it. Previews and tests:
  `RatingComponent.preview(4.0, label = "Food")`, `OpenUIBinding.preview(3)`, `OpenUIActionPlan.preview { }`,
  `OpenUIChildren.preview({ ... })`.

**`@OpenUIName("x")`** (argument required): on a component, model, action, function or tool its name; on a parameter
the prop name (or write `` `in`: String ``); on an enum entry its value; on an enum, union or plain data class the
type prints by name with its schema in `$defs/x` (lang-core `tagSchemaId`); `@OpenUIName("Rules") typealias Rules =
OpenUIRules` prints `rules?: Rules`. A one-case sealed interface is that case's type: `@OpenUIName("Color") sealed
interface Color { @JvmInline value class V(val v: String) : Color }` is `color?: Color`. Names are identifiers (a
tool also takes `.` and `-`; an enum value is any non-empty string), unique where used, else a build error. Suppress
ktlint/detekt enum-naming warnings for OpenUI enums.

## Actions

`onBook: OpenUIActionPlan? = null` takes any plan (`@ToAssistant`, `@OpenUrl`, `@Set`, `@Reset`, `@Run`, yours). It
is null when the model wrote none. Calling it runs the plan, also while the message streams (as react-lang; disable the control with
`LocalOpenUIIsStreaming` if a tap should wait); a press while its mutation is loading does nothing. The
press label is the plan's `@ToAssistant` message, else the component's name. Plain lambdas are never actions. An
unknown step is skipped and the plan continues.

- `LocalOpenUITrigger.current(label, plan, validateForm, itemContext)` (react `useTriggerAction`): with
  `validateForm = true` the enclosing form is validated first unless the plan only does `@Set`/`@Reset`/`@OpenUrl`
  (a failing field stops it); without a plan it sends `label` as the next message. `itemContext` adds `Selected
  item: <JSON>` to each `@ToAssistant` step (react-ui `withItemContext`). `LocalOpenUIIsStreaming.current` (react
  `useIsStreaming`); `LocalOpenUIQueryLoading.current`: a query is fetching, a refetch
  included (react `useIsQueryLoading`).
- `actions = openUIActions { on(CopyToClipboardAction) { copy(it.text) } }`: a handled custom action skips
  `onAction`, an unhandled one arrives as `OpenUIActionEvent.Custom`. `tools` and `actions` may be built inline.

`onAction` gets a closed `OpenUIActionEvent`: `ContinueConversation(message, context)`, `OpenUrl(url)`,
`Custom(name, params)`, each with `humanFriendlyMessage`, `formName` (null outside a form), `formState` (`{form:
{field: {value}}}` when the form has stored a field, else the page state with its `$variables`). The renderer opens no link: `@OpenUrl` reaches the
app only as `OpenUrl(url)`, as written with what a URL cannot hold percent-encoded as iOS Foundation does (`a b`
gives `a%20b`), and only for http and https (as iOS; any other scheme, a relative link or a host with a space is
skipped silently and the plan goes on). Markdown links in a library go to the app's `LocalUriHandler`.

## Two-way (bindings)

`x: OpenUIBinding<T>` is `$binding<T>` (react `reactive()`); read and write `x.value`. `Stepper($guests)` writes the
variable; `Stepper(3)` starts at 3 and keeps edits in the message state under the prop's name (the form's entry
inside a form, else page level); two components with that prop name in one scope share it, so pass a `$variable`.
`x.clear()` sets it to null as react's `setValue(null)` (a `$variable` stores undefined; a literal one reads its literal
again); a form field's `field.value = null` does the same for a nullable field.

- Unset (streaming, or an optional binding left out): null for `T?`, else the type's empty value or
  `OpenUIValue.NULL`. `T` is a scalar, enum, list, map, `OpenUIValue` or union of values.
- A required union reads its first case holding a scalar or list, with that empty value (react: `undefined`); a
  union without one is a build error: use `OpenUIBinding<Value?>`. Optional exactly when `T` is nullable;
  `OpenUIBinding<T>?` and a default are build errors; a write while streaming lands (react; controls are disabled).

## Forms

A field takes `name`, `rules: OpenUIRules? = null` and a value binding, and calls `rememberOpenUIField(name, value,
rules = null, default = null)` (react `useStateField` + `useFormValidation`):

```kotlin
@OpenUIComponent @Composable
fun SeatField(name: String, rules: OpenUIRules? = null, value: OpenUIBinding<String?>, modifier: Modifier = Modifier) {
    val seat = rememberOpenUIField(name, value, rules)
    BasicTextField(seat.value ?: "", { seat.value = it }, modifier.onFocusChanged { seat.focusChanged(it.isFocused) }, enabled = seat.enabled)
    seat.error?.let { BasicText(it) }
}
```

- Read and write only `seat.value` (or `var x by field`), never the `value` parameter (the raw input). The field
  (`OpenUIField<T>`, Swift `OpenUIField<Value>`) has `error`, `enabled` (false while streaming),
  `focusChanged(focused)` and `validate()` (react `validateField` on the field's own value and rules; choice
  controls call it after each pick; text fields validate on blur), all snapshot state. Pass every focus event; the initial "not
  focused" is not a blur. One call per field.
- Its value: the model's `$var` if passed, else the value under `name` in the enclosing form (the literal is the
  initial value, stored once streaming ends so a submit sends what is shown), else page state; always saved with
  the message state. A press in a form sends `{form: entry}`, or `{}` while the form has no entry.
- No value prop (react-ui Chips): `rememberOpenUIField(name, rules = rules)`, an `OpenUIField<OpenUIValue>`, NULL when empty.
  `default` shows while streaming and is stored once at the end if nothing is; a cleared value stays cleared.
- After streaming, a field with rules registers with its form while shown; submit validates registered raw values
  (`{required: true}` fails an untouched one; a hidden one is skipped). An edit or focus clears the error; blur
  after focus validates. Outside a message it keeps local state.

`OpenUIForm(name) { ... }` is your own form (react-ui Form): fields drawn inside store under `name` and validate
together; `OpenUIFormScope.submit(label, action)` validates, then runs the action (or sends the label) with the form
state. A nested form is its own. A value belongs to the form it is called or drawn in (react `FormNameContext`); a
component's own props, to the form the component is drawn in. `LocalOpenUIFormName.current` is the innermost form's name, null outside one (react `useFormName()`). Without a name prop, key by statement:
`LocalOpenUIStatementId.current ?: "picker"` (react `statementId`).

## Children and unions (+ OpenUIRender)

A union is a sealed interface; the first fitting case wins (zod) and `when` is exhaustive:

| Case | Is |
| --- | --- |
| `@JvmInline value class Stars(val v: RatingComponent)` | a component (wraps its handle) |
| `@JvmInline value class Text(val v: String)` | a value |
| `data class Price(val amount: Double, val currency: String)` | an object |
| `@OpenUIName("percent") data object Percent` | a literal |
| a case holding another union | its cases, flattened |
| `Kids(val v: List<Node>)` | a children list (one per union; never `OpenUIChildren`) |

When every case holds a component, `<Union>.invoke()` is generated (`tiles.forEach { it() }`; import it from the
union's package). `child.component(IconComponent)` is a child as that component's handle (`?.name`; Swift
`child.component(Icon.self)`), null for another component, a string or a preview child. In `OpenUIChildren` every item of the `any[]` prop is there as written:
`child.value` is a string, number or boolean, null, a plain object or a nested array (drawn flat; null and objects
draw nothing). Each `OpenUIChild` has `typeName` (null for a value) and
`Content(modifier)`, which draws it. Data class props may hold components and lists nest
(`List<List<ButtonComponent>>`); components cannot go in an object inside a list, a map, or an action, tool or
function param.

`OpenUIRender(value)` draws an `OpenUIValue` as react `renderNode`: parser-made components as children, scalars as
text, lists item by item; null and objects draw nothing; tool results shaped like components stay data. It is the
only way to draw components inside an `OpenUIValue` (`OpenUIRender(rows[0]["label"])`). String and number children
are drawn in `LocalOpenUITextStyle.current` (default `TextStyle.Default`), which a component library provides.

## Models

`@OpenUIModel data class Series(val category: String, val values: List<Double>)` is listed like a component; a
parent takes `List<Series>` and reads its fields. Its constructor follows the prop rules (it may hold
`OpenUIChildren` and components); an `OpenUIBinding` is a build error. Alone it draws nothing.

## Functions

`@OpenUIFunction fun formatPrice(amount: Double, currency: String = "EUR"): String` is `@FormatPrice(...)`. Params
and result use the data types without components (unions, maps, data classes work); a nullable result prints without
`| null`; an optional param may precede a required one. A throw (an `Error` such as `TODO()` too) is a null result
with `runtime-error` `@Name threw: <message>`, as react-lang; so is an argument that fits none of its types (react
calls the function with it). A `List<OpenUIValue>` keeps its `null` items.

## Tools

```kotlin
/**
 * The weather in a city.
 * @property city the city name
 */
@OpenUITool data class GetWeather(val city: String) : OpenUITool.Returns<Weather>
val AppTools = openUITools { on(GetWeatherTool) { args -> api.weather(args.city) } }   // suspend is fine
```

- Name: snake_case of the class (`GetURLPreview` is `get_url_preview`) or `@OpenUIName`; KDoc summary and
  `@property` texts go to the spec; each tag must start its own line. `Returns<Unit>` has no result; an `object` takes no arguments.
- Types as props, encoded by OpenUI (no `@Serializable` needed; an existing one works). A handler of the wrong
  return type does not compile. Use string IDs: numbers lose precision above 2^53.
- Handlers run on the main thread. An exception is `tool-error` with the handler's own message appended, as
  react-lang (`Query "x" failed: connection refused`; OpenUI never adds the arguments or results); with `tools` passed, a call nothing answers is `tool-not-found`
  (hint: the answered names), only when called. With no `tools` (react-lang without a `toolProvider`), queries
  keep their defaults and nothing is reported. `tool("name") { ... }` answers by name (not in
  the spec); `OpenUIToolProvider { name, args -> ... }` plugs in any source (MCP).
- `OpenUITools(mapOf("search" to { args -> ... }))` is the function-map provider (react Renderer's function map,
  Swift `OpenUITools`); `names` lists its tools. A provider throws `OpenUIToolNotFound(name, available)` for a
  name it does not answer: the message reports `tool-not-found`, its hint the `available` names.
- A failed query reads its defaults. A query refetches when its args change, at most once per burst; a stale answer
  never overwrites a newer one; fetches stop when the message leaves (and nothing keeps its holder). New text (an edit, a regenerated message)
  keeps the query results and mutation results: an unchanged query is not fetched again. While streaming a
  query has not run: `q.x` reads null (react).
- A mutation step awaits its tool; a failure halts the plan (`mutation/tool-error`). The call itself is not
  cancelled when the view leaves; the rest of the plan stops unless the holder is kept.

## The library

`OpenUILibrary(root = TripCardComponent, components, componentGroups, functions, actions, tools)` (react
`createLibrary`), `OpenUILibrary(AppOpenUI, root = ...)`, or `baseLibrary.extend(...)` /
`extend(FlightsOpenUI, HotelsOpenUI)` (the root stays the base's). List order is prompt order. `OpenUIGroup(name,
components, notes)` adds a heading after the base's; groups are kept as given (react), one of the same name too. A duplicate name (`extend` never
replaces) or a group naming an unknown component throws `OpenUILibraryException` when built. Build a library once
and share it. No builder API: `OpenUIComponentDefinition` is for generated code (`@OpenUIInternalApi`); to change a
library's component, copy its source and `extend`. Each library owns its look. `library.componentNames` lists its
components; `library.component(name)` gives one's `name` and positional `props`, or null.

## Render (OpenUIView)

`OpenUIView(source, isStreaming, library, modifier, state, tools, actions, onAction, onError, onStateUpdate, content)`

- Pass the whole text so far on each chunk, `isStreaming = false` at the end. Appends parse incrementally, once per
  frame; text that does not extend the previous replaces it. A stored message goes through the same
  stream parser. While streaming, controls are disabled (a press or write still lands, as react), queries wait
  and no errors are reported.
- `state = rememberOpenUIState(saved)` survives recomposition, rotation and process death. Persist `state.toJson()`
  (from `onStateUpdate`) and pass it back; a `saved` arriving later loads while the user has not edited. A state
  over 4,096 characters of JSON is not put in the Bundle and reports a `size-limit` warning: persist it yourself. A
  message scrolled out of a `LazyColumn` returns as saved. `onStateUpdate(state)` fires once per user edit or action
  change (`@Set`, `@Reset`), never for defaults or restore; the state it reports holds every `$variable`, declared
  defaults included (`{"$name": "Ann", "$trip": "Round trip"}`).
- Hoist the holder per message to keep its query and mutation results too (in memory, never in the Bundle). A
  holder from `rememberOpenUIState` called above the `LazyColumn` (in a `key(message.id)` per message), or one
  the app keeps in a ViewModel (`OpenUIStateHolder(saved)`, registered with `addCloseable(holder)`), keeps the
  message's runtime while the view is away: a message scrolled back (or, from a ViewModel, rotated) shows its
  results without fetching again, a mutation that finished meanwhile shows its result and its plan's later steps
  ran, and only polling pauses. A holder remembered next to the view leaves with it: the message starts fresh
  (react-lang remounting a Renderer) and a plan waiting on a mutation stops. `close()` releases an app holder.
- `OpenUIState.fromJson(json)` throws `OpenUIException` (`parse-failed`) on invalid JSON or JSON that is not an
  object (Swift `OpenUIState(json:)`); `rememberOpenUIState(saved)` starts empty for such a `saved`. An
  `OpenUIState` has `keys`, `state[key]`, `toJson()` and `OpenUIState.EMPTY`; `holder.state` is the state now
  (snapshot state). `OpenUIStateHolder.Saver` is the Bundle saver, `MAX_SAVED_CHARS` (4,096) its cap.
- Values: `OpenUIValue.of(String | Double | Boolean)`, `OpenUIValue.from(x)` for a Kotlin value (null, String,
  Boolean, Number, Map, List or an `OpenUIValue`), and `openUIDisplayText(value, maxCharacters)`, JavaScript
  `String(value)` cut to a bound (chart labels).
- Fixed limits: a message of 1,048,576 UTF-8 bytes, 10,000 components and values drawn as children (data a
  component reads itself does not count; at most 200,000 values searched for components), 65,536 characters of one text, a query
  polling at most once a second and 20 polling queries, nesting 128 deep, and per evaluation 1,000,000 steps and
  4,194,304 UTF-16 units of built strings. Past a limit it draws what fits and reports `size-limit` / `depth-limit`; it
  never crashes.
- `content` (react Renderer slots) runs on `OpenUIViewScope`: `query` (`isLoading`, `errors`, `isRetrying`,
  `retry()`; react `useRendererQuery`), `Content(modifier)` (dimmed while a query loads, kept but hidden after one
  failed), `DefaultContent(modifier)` (dimmed under a spinner; the default).
- Inside a component the same state is `LocalOpenUIQuery.current` (react `useRendererQuery()`, Swift
  `\.openUIQuery`); outside a message it is idle. `retry()` with no failed query does nothing (react refetches all).

```kotlin
OpenUIView(text, streaming, AppLibrary) {
    Content()
    if (query.errors.isNotEmpty()) Button(onClick = query::retry) { Text("Retry") }
}
```

## Export the spec + backend

`./gradlew :app:openuiExportSpec` writes `app/build/openui/openui-spec.json` for the `openui { library = "..." }`
val (top-level or in a top-level object); `-Popenui.specFile=...` sets the path, `-Popenui.variant=paidRelease` (or
`openui { variant = ... }`) the Android variant. Run alone without a library it fails; across all modules it skips
those. In CI, export and `git diff --exit-code` the file. In your own code the same JSON is `library.specJson`.
The export loads the library on the JVM, without Android: if it fails with `NoClassDefFoundError: android/...`, a
top-level declaration in the library's file touches Android; keep top-level declarations there Android-free.

The file is lang-core's LibrarySpec plus `tools`; the app never sends it. On the backend, build the system
prompt with lang-core:

```ts
const spec = JSON.parse(readFileSync("openui-spec.json", "utf8"));
const systemPrompt = generateSystemPrompt({ library: spec, promptOptions: { tools: spec.tools ?? [] } });
```

`promptOptions.tools` replaces the spec's `tools`: add server tools as `[...(spec.tools ?? []), ...serverTools]`.
The spec has no `tools` key when the library declares none.

The backend gets the history (assistant turns as their OpenUI Lang, a press's `formState`),
streams SSE `data:` frames `{"delta": ...}`, `{"done": true}`, `{"error": ...}` (`: keep-alive` while running its
own tools), holds back a model call's text until the call ends without a tool call, and keeps the API keys.

## Errors

`onError(list)` fires after streaming, again whenever the list changes, and empty once all is resolved.

| `OpenUIError` field | Meaning |
| --- | --- |
| `code` | `code.wire`: `missing-required`, `type-mismatch`, `unknown-component`, `tool-error`, `tool-not-found`, `size-limit`, ... |
| `message`, `hint` | a sentence for people or a model; the fix, or null |
| `source` | `parser`, `runtime`, `query`, `mutation` |
| `statementId`, `component`, `path`, `toolName` | where, or null |
| `severity` | `Warning` when the rest still renders, else null |

The enums are `OpenUIErrorCode`, `OpenUIErrorSource` and `OpenUIErrorSeverity`: `errors.filter { it.source == OpenUIErrorSource.Query }`.
An API that rejects its input (`OpenUIState.fromJson`) throws `OpenUIException`, whose `error` is an `OpenUIError`.

## v1 gaps and deviations

- No error boundary (Compose cannot catch in composables); library components never throw.
- A typed field cannot go inside a react-ui-style `Form` or `FormControl` whose signature lists only the built-in
  inputs: it stands alone or in your `OpenUIForm`, and the model reads it through a `$variable`.
- `onStateUpdate` fires once per change (react-lang 1.3: twice for a form-field edit).
- Union props are checked: a number or boolean given to a union with a `String` case is its text; any other value
  fitting no case, a lone component in a union of values too, is `type-mismatch` and dropped (react-lang 1.3
  passes it unchecked).
- A form field's shown literal is submitted (react-lang 1.3: not stored).
- `mergeStatements` skips an incomplete patch statement (unclosed string or bracket) instead of merging it.
- A plan stops when its message is replaced (React: on unmount); `tools` going to or from null drops cached results.
- No `prompt()`: the backend builds the prompt from the exported spec.
- Own keys only: `constructor` and `__proto__` are ordinary names (`@constructor(...)` is `unknown-function`; a rule
  named after a prototype member is skipped); a `__proto__` key in a program object is dropped. Host values (tool
  results, app JSON) are never read as components, plans or bindings.
- Nesting past 128 is null with `depth-limit`; an over-long string is `size-limit`. Regex `pattern` rules run on a
  bounded engine (ES2025 syntax); a rejected pattern or exhausted budget passes the rule. `meta.unresolved` lists
  each name once.

## The same on iOS

The Swift renderer (`packages/swift-lang`) prints the same prompt for the same library: both test the same shared
fixture against react-lang byte for byte (`openui-fixture-it` here, `SharedFixtureTests` there).

| Kotlin | Swift |
| --- | --- |
| generated values (`FlightCardComponent`) or the module object `AppOpenUI` | types (`FlightCard.self`); no module object |
| `x: OpenUIBinding<T?>` | `@OpenUIBinding var x: T?` |
| plain `data class` | `@OpenUIModel(.inline)` |
| `sealed interface` | `@OpenUIModel enum` |
| one-case sealed interface | one-case enum |

## Build and test

JDK 17+. From `packages/kotlin-lang`:

```sh
./gradlew build                                   # parser, runtime, processor and shared fixture tests
openui-ksp/src/test/incremental/check.sh          # KSP incremental processing keeps generated code
./gradlew publishAllToLocalRepository -Popenui.localRepo=/tmp/openui-repo
```

The Gradle plugin (`openui-gradle-plugin/`, an included build) has no tests, and `build` does not compile it; the
publish tasks build it.

The parity tests compute their references in Node at test time from this repository's packages: the shared
fixture's prompt (lang-core's `generateSystemPrompt`) and onError through `packages/react-lang`, the streaming
parser's per-prefix results through `packages/lang-core`, and react-ui's library spec through `packages/react-ui`
(`pnpm install`, then `pnpm --filter "@openuidev/react-ui..." build`, which builds all three). Without Node or a
built package those tests are skipped. `-Popenui.reactLang=<dir>` / `OPENUI_REACT_LANG`,
`-Popenui.langCore=<dir>` / `OPENUI_LANG_CORE` and `-Popenui.reactUi=<dir>` / `OPENUI_REACT_UI` point them at
another install.

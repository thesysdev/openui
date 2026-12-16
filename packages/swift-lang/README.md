# OpenUI for SwiftUI

Render the interfaces a model writes, natively, while it streams them. The model replies in OpenUI
Lang (`root = Screen([...])`); this package parses each partial reply, runs its state, forms,
actions and tool queries, draws it with your components, and tells you what the user did. It
follows `@openuidev/react-lang` 1.3. iOS 17+, macOS 14+, Swift 6.4 (Xcode 27+). Version 1.3.0.

Products: `OpenUIApp` (the live `OpenUIView`, its setup modifiers and the typed action and tool
handlers; the main app links this), `OpenUI` (the SwiftUI runtime and the macros: components,
`OpenUILibrary`, spec export, snapshots and press delivery; apps and widget extensions) and
`OpenUILang` (the parser and headless runtime, a port of `@openuidev/lang-core` 1.3). The API matches the Android
SDK's; both export the same spec and prompt for one library (`Tests/SharedFixtureTests`).

## Install

```swift
dependencies: [.package(url: "https://github.com/thesysdev/openui", from: "1.3.0")],
// target dependencies, the main app:
.product(name: "OpenUIApp", package: "openui"),
// target dependencies, a widget extension or another snapshot host:
.product(name: "OpenUI", package: "openui"),
```

In Xcode: File > Add Package Dependencies, enter the URL, pick Up to Next Major from `1.3.0`. The macros are a compiler
plugin built from swift-syntax (Apple's prebuilt for the accepted versions, 604 up to 700); nothing
of it ships in your app. `import OpenUIApp` is enough in the app: it re-exports `OpenUI`, which
re-exports the `OpenUILang` types its API hands you (`OpenUIValue`, `OpenUIError`, `OpenUIElement`,
an action plan's steps), so their members are visible with Xcode's member import visibility on.
Files that only define components or the library can `import OpenUI`, so they compile into both the
app and a widget target.

When you add the package by URL, the first build asks you to trust the `OpenUIMacros` macro: click
Trust & Enable. Command-line builds (`xcodebuild`) need `-skipMacroValidation` or a prior trust in Xcode.

Xcode 27 (Swift 6.4) or later: `@OpenUIComponent` puts a body macro on your view's `var body`, which
Swift accepts on a property from 6.4. Xcode 26 (Swift 6.2, 6.3) reports the package's tools version
6.4 when it resolves it.

To work on the SDK: `swift build` and `swift test` in `packages/swift-lang`. The prompt half of the
shared fixture runs lang-core in Node from this repository's `packages/react-lang` (after
`pnpm install` and its build), or the `package.json` named by `OPENUI_REACT_LANG_PACKAGE_JSON`; it
is skipped otherwise.

## Quick start

```swift
import OpenUIApp
import SwiftUI

/// A flight between two airports.
@OpenUIComponent
struct FlightCard: View {
    var from: String
    var to: String
    var price: Double?
    var onBook: OpenUIActionPlan?
    var body: some View { Button("\(from) → \(to)") { onBook?() } }
}

/// A screen.
@OpenUIComponent
struct Screen: View {
    var title: String
    var children: [FlightCard]
    var body: some View { VStack { Text(title); ForEach(children.indices, id: \.self) { children[$0] } } }
}

let library = OpenUILibrary(root: Screen.self, components: [Screen.self, FlightCard.self])

// One assistant message in your chat. `send` is your chat's own: it sends the next user turn.
struct AssistantMessage: View {
    var text: String // the OpenUI Lang so far
    var isStreaming: Bool
    var send: (String) -> Void
    @State private var state = OpenUIState([:])
    @Environment(\.openURL) private var openURL

    var body: some View {
        OpenUIView(text, isStreaming: isStreaming, state: $state)
            .openUILibrary(library)
            .onOpenUIAction { event in
                switch event {
                case .openURL(let url, _): openURL(url)
                case .continueConversation: send(event.humanFriendlyMessage)
                case .custom: break
                }
            }
    }
}
```

The prompt lists `Screen(title: string, children: FlightCard[])` and `FlightCard(from: string, to:
string, price?: number, onBook?: ActionExpression)`; the model replies
`root = Screen("Flights", [FlightCard("DEL", "GOI", 6120)])`.

- **Streaming.** Pass the growing text on every chunk and `isStreaming: false` when the reply
  ends. Text that extends the previous text is parsed incrementally; anything else (an edit
  merged with `mergeStatements`, a regenerated message) is parsed afresh, keeping state, query
  results and mutation results: a query whose tool and args did not change is not fetched again.
  While it streams, controls are disabled, queries wait and errors are held
  back. Pass the text straight in, not through `.onChange` (SwiftUI drops repeated `onChange`
  actions in one frame).
- **Modifiers** (`.openUILibrary`, `.openUITool`, `.openUITools`, `.onOpenUIAction`,
  `.onOpenUIError`) are environment values: write them on each `OpenUIView` or on a container.
  Write `.onOpenUIError` on each message: each one reports its own list, so one handler on a
  container sees a message without errors clear another's.
  Without `.openUILibrary` the view draws a one-line setup error; OpenUI ships no components.
- **State** (`state:`, optional) is react-lang's `initialState` + `onStateUpdate`: every user
  change (an edit, `@Set`, `@Reset`) writes it, declared defaults included; setting it restores a saved state. Start empty with `OpenUIState([:])` (`@State var state = OpenUIState([:])` for a
  single view); save `state.json`, restore with `OpenUIState(json:)`. `$` keys are variables, other
  keys are fields (`{"contact": {"email": {"value": "a@b.c"}}}`).
- **Links** (`@OpenUrl`, tapped markdown links) reach `.onOpenUIAction` as `.openURL(url, _)`,
  http and https only (any other `@OpenUrl` link, `javascript:` or `mailto:`, is skipped and the
  plan goes on). OpenUI opens nothing: your handler opens it (react-lang's `onAction` too).
  Any other link a component opens (`Link` to `tel:` or `mailto:`) goes to the `openURL` around
  `OpenUIView`, as outside it.
- **Main-actor default isolation** (new Xcode 26 targets): the expansions compile there; write
  `nonisolated` on a library function's `callAsFunction()`.

## The four kinds

| Kind | Prompt | Swift | Android |
| --- | --- | --- | --- |
| Component: draws itself | `FlightCard(from: string, to: string)` | `@OpenUIComponent struct FlightCard: View` | `@OpenUIComponent @Composable fun FlightCard(...)` |
| Model: named data its parent reads | `Series(name: string, values: number[])` | `@OpenUIModel struct Series` | `@OpenUIModel data class Series(...)` |
| Inline object | `{src: string, alt?: string}` | `@OpenUIModel(.inline) struct ImageRef` | a plain `data class ImageRef(...)` |
| Union | `string \| {src: string, alt?: string} \| FlightCard` | `@OpenUIModel enum Leading` | `sealed interface Leading` |

Components and models are registered in the library and listed in the prompt; the root is a
component. Inline objects and unions are not registered: they print where they are used.

## Components and props

A component's stored properties are the props the model writes, in declaration order:

| You write | The model sees |
| --- | --- |
| `var title: String`, `Bool`, `Int`, `Double` (`Float`, `CGFloat`) | `title: string`, `boolean`, `number` (required) |
| `var max: Int = 5`, `var label: String?` | `max?: number` (default 5), `label?: string` |
| `var size: Size = .medium`, `enum Size: String, OpenUIChoice { case small, medium }` | `size?: "small" \| "medium"` (raw values) |
| `var stars: Stars`, `enum Stars: Int, OpenUIChoice { case one = 1, two }` | `stars: 1 \| 2` |
| `var tags: [String]`, `var flags: [String: Bool]` | `tags: string[]`, `flags: Record<string, boolean>` |
| `var image: ImageRef` / `var series: [Series]` / `var leading: Leading` | `image: {src: string, alt?: string}` / `series: Series[]` / the union |
| `var flights: [FlightCard]` | `flights: FlightCard[]` |
| `var content: OpenUIChildren` | `content: any[]` |
| `var onBook: OpenUIActionPlan?` | `onBook?: ActionExpression` |
| `@OpenUIBinding var count: Int` | `count: $binding<number>` |
| `var data: OpenUIValue?` | `data?: any` |

- **Order matters**: add new props at the end. Any order of required and optional props works.
- **`///` comments**: the summary paragraph of the type's doc comment is prompt text, sent with
  every request. A property's doc comment becomes that prop's `description` in the spec's JSON
  schema; lang-core's prompt prints only the signature and the type's summary, so put what the
  model must know about a prop in the type's summary.
- **Optional** means an optional type or an initial value (a two-way prop: only an optional type).
  Optional props are `nil` until they arrive; strings grow while streaming. A component draws once
  its required props arrived. The initial value is copied into the spec the model reads, so it is a
  constant written out: a literal, an implicit member (`.large`) or an array of them (write `= 8`,
  not `= Self.defaultSpacing` or `= UUID().uuidString`; the macro says so).
- **Not props**: `@State`, `@Environment` and other wrapped properties, `private` properties with a
  value, computed properties, `static` and `let` constants with a value.
- **Compile errors name the fix**: closures (use `OpenUIActionPlan?` or `OpenUIChildren`),
  `@Binding` (use `@OpenUIBinding`), `@ViewBuilder` content or a generic view (use
  `OpenUIChildren`), types the model cannot write (`Date`, `URL`: use `String`), tuples, a wrapped
  property with no value.
- **Values**: a value of the wrong type (from a `$variable` or a tool) reads as nil; an `Int`
  written as 2.6 reads as 3 with a `type-mismatch` warning.
- **Keyword names** work with backticks: `` var `default`: String `` is the prop `default`.
- **Drawing nothing**: a view returns `OpenUIEmpty()` (react's `null`).

**Values**: `OpenUIValue` (an `OpenUIValue` prop, a tool's arguments, an event's params) reads with
`stringValue`, `numberValue`, `boolValue` and `arrayValue` (nil for another type), `isNull`,
`value[key: "name"]` (an object's own key), `displayString` (JavaScript `String(value)`),
`jsonString` and `decode(T.self)` (any `Decodable`, through JSON).

### `@OpenUIName`

`@OpenUIName("x")` sets the name the model sees (a letter or `_`, then letters, digits or `_`):
on a component or model (`@OpenUIName("Text") @OpenUIComponent struct OIUText`), a function or
action (`@Range(...)`), a tool (`find_flights`; `.` and `-` allowed), a prop or param
(`@OpenUIName("body") var bodyText`), or a type, which then prints by name and sits once in
`$defs` (lang-core `tagSchemaId`): an inline object, a union, a choice enum (with `@OpenUIModel`),
or a children type (`@OpenUIName("Node") @OpenUIModel enum Node { case entry(OpenUIEntry) }`). A
choice's wire values stay its raw values. Two props with one name are a compile error; two types
with one name, or a type named like a component, are a wrong definition (see the library).

## Actions

An action prop is `OpenUIActionPlan?` (react-lang `ActionExpression`: `@ToAssistant`, `@OpenUrl`,
`@Set`, `@Reset`, `@Run`, a library action, or `Action([...])`). Call it from your control
(`onBook?()`, on the main actor). Steps run in order; a step the runtime does not know is skipped, as react-lang
skips it. Your own button can press as react-ui's Button does, with `@Environment(\.openUITrigger)` and
`@Environment(\.openUIIsStreaming)`: `trigger(label, action, validateForm: true)`; with no action it continues the conversation with
`label`; it first validates the enclosing form when the action talks to the assistant, runs a
mutation or is a library action (react-ui's primary Button). The event carries the form's name
and state. For an item of a list, `trigger(label, action, itemContext: .record([("itemIndex", .number(i))]))`
is react-ui `withItemContext`: the action's `@ToAssistant` steps carry `Selected item: <JSON>` in
their context (with no action, the event's `params` are the item's fields). In a `#Preview`, `OpenUIActionPlan { ... }` gives a plan that runs a closure, and `OpenUITrigger()` a trigger that runs it.
`@Environment(\.openUIQueryLoading)` (react-lang `useIsQueryLoading`) is true while any query fetches, refetches included: for a placeholder, check it and that there is no data yet (react-ui Table: loading and no rows).
`@Environment(\.openUIQuery)` (react-lang `useRendererQuery()`) gives `isLoading`, the failed queries' `errors`, `isRetrying` and `retry()`, for an error and Retry UI.

A library action (react-lang `defineAction`) is a struct whose properties are its params:
`/// Copy a text.` `@OpenUIAction struct CopyToClipboard { var text: String }` lists
`@CopyToClipboard(text: string) — Copy a text.` A typed handler consumes its action; others reach
the general handler as `.custom`:

```swift
OpenUIView(text, isStreaming: isStreaming)
    .onOpenUIAction(CopyToClipboard.self) { copy in UIPasteboard.general.string = copy.text }
    .onOpenUIAction { event in
        switch event {
        case .continueConversation: send(event.humanFriendlyMessage)  // @ToAssistant, or no action
        case .custom(let name, let params, _): print(name, params)
        case .openURL(let url, _): openURL(url)                      // @OpenUrl or a tapped link
        }
    }
```

Every event has `type`, `params`, `humanFriendlyMessage`, `formName` and `formState`; the last three
are also `event.context` (`OpenUIActionContext`), the same for every case. `formState` is an
`OpenUIState?`: send `event.formState?.json` (an `OpenUIValue` serializes with `jsonString`).

The message state is `OpenUIState`: `OpenUIState(["$count": .number(2)])` builds one (previews,
tests) and `OpenUIState([:])` an empty one; `state.json` serializes it, `state.keys` lists its keys
in order and `state["$count"]` reads one.

## Two-way values

`@OpenUIBinding var count: Int` prints `count: $binding<number>`; draw it with
`Stepper("\(count)", value: $count.binding)`.

- The model passes `$passengers` (read and written) or a literal (the first value). The type may
  be a scalar, a choice, an array, a record, `OpenUIValue` or a union with a scalar or array case.
- `count` reads and writes; `$count.binding` is a SwiftUI `Binding`; `$count` is what
  `OpenUIFormField` takes.
- Optional only when the type is optional; an initial value needs it (`var count: Int? = 1`).
- While the bound `$variable` is undefined it reads as the type's empty value (`""`, `0`, `false`,
  `nil`, `[]`) or the initial value. With a literal, what the user set is kept in the message state
  under the prop's name, so two components with the same prop name share it (as react-ui's Modal
  keeps `open`).
- Writes are user changes. A write lands even while the message streams (react-lang does not
  block it; disable the control with `enabled` meanwhile). In a `#Preview` it keeps local state.

## Forms

A field is a component with a `name`, optional `rules` (`OpenUIRules`) and an `@OpenUIBinding`
value, its control drawn in `OpenUIFormField`; read and write the value only through `field`:

```swift
/// Pick a seat.
@OpenUIComponent
struct SeatPicker: View {
    var name: String
    var seats: [String]
    var rules: OpenUIRules?
    @OpenUIBinding var value: String?
    var body: some View {
        OpenUIFormField(name, value: $value, rules: rules) { field in
            Picker("Seat", selection: field.$value) {
                Text("None").tag(String?.none)
                ForEach(seats, id: \.self) { Text($0).tag(Optional($0)) }
            }
                .disabled(!field.enabled)
            if let error = field.error { Text(error).foregroundStyle(.red) }
        }
    }
}
```

Rules (react-ui's `rules`): `required` (empty or untouched fails), `email`, `url`, `numeric`,
`min`/`max` (numbers), `minLength`/`maxLength` (characters or items), `pattern` (a regex).

- `field` has `value`, `$value`, `error`, `enabled` (false while streaming),
  `focusChanged(_:)` (focus clears the error, leaving validates, as react-ui Input) and
  `validate()` (react-lang `validateField`: a choice control validates after each pick, as
  react-ui Select).
- The value follows lang-core `resolveStateField`: the bound `$variable`, else the value stored
  under `name` in the enclosing form's entry (outside a form, at page level), else the literal.
  The value the field shows first (the model's literal, else the initial value) is stored once the
  message is done, while nothing else is stored, and again when the value is cleared, so an
  untouched field submits what it shows.
- A field with no value prop (react-lang `useStateField(name)`, as react-ui Chips) leaves out
  `value`: `OpenUIFormField(name, rules: rules, default: "a") { (field: OpenUIField<String?>) in ... }`
  reads only what is stored under `name`; `default` is stored once the message is done.
- A field registers its rules while its view is alive (react: while it is mounted), off screen
  included: scrolled out of a lazy list or on another tab. A field SwiftUI has not drawn yet (rows
  of a `List`, `LazyVStack` or paged `TabView` never shown) is not registered and not validated,
  where react validates every mounted field: do not put a form's fields in a lazy container.
  A change clears its error.
- `$count.clear()` sets it to null as react's `setValue(null)` (a `$variable` stores undefined; a
  literal one reads its literal again); a nullable form field's `field.value = nil` does the same.
- A field with no name prop can key by its statement: `@Environment(\.openUIStatementId)`.

`OpenUIForm(name) { form in ... }` opens a form around what its block draws (react-lang
FormNameContext): fields and presses inside belong to it, and `form.submit(label, action)`
validates its registered fields before it runs the action (or continues with the label). Nested
forms are separate; a form's messages go when it leaves the screen. The event carries `formName`
and `formState`, an `OpenUIState` (`formState?.json` is `{"review": {"email": {"value": "a@b.c"}}}`);
send them with the next turn. A form with nothing stored sends the whole page state. A form's values are
kept by its name, so an edit that adds or reorders forms keeps them; a renamed form starts empty.
`@Environment(\.openUIFormName)` is the innermost form's name, nil outside one (react `useFormName()`).

## Children and unions

`var content: OpenUIChildren` takes any components; draw it in your layout or iterate it
(`OpenUIEntry` is `.child(_)` or `.scalar(_)`): one entry per item the model wrote (react's
`props.children`); `entry.value` is a non-component item as written, nulls, plain objects and
nested arrays included, which draw as react-lang `renderNode` draws them (nothing, nothing, the
items in place). `OpenUIChildren` is also a collection (`content.isEmpty`,
`ForEach(content.indices, id: \.self) { content[$0] }`). A child tells its type, `child.typeName`, and its
props as a typed component, `child.component(TabItem.self)?.label` (react's `child.typeName`,
`child.props`). An exact type (`[FlightCard]`) takes those only; a nested list in it (`[list]` with `list` an
`@Each`) is its items in place.

On an enum, `@OpenUIModel` makes a union, one case per type, printed as `A | B` in case order; a
value decodes as the first case that fits. In a component prop, a number or boolean that fits no
case becomes its text when a case is `string` (a function's or action's argument does not); any other value that fits no case, a lone component in a union of values
too, is a `type-mismatch` and dropped (react-lang passes it through unchecked). Draw the case with `switch`; a component case holds the
component's struct, still its own element:
`@OpenUIModel enum Leading { case text(String); case image(ImageRef); case flightCard(FlightCard) }`.

- A case may be a children list (`case nodes([Node])`, `string | Node[]`). A one-case enum is its
  case's type. A union of unions is one union.
- Components cannot be record values, and a component cannot hold itself directly (use an array).

`OpenUIRender(value)` draws any `OpenUIValue` as react-lang's `renderNode(value)`: a component the
model wrote in this component's props as itself, a string, number or boolean as text, an array as
its items, null and objects as nothing. Data shaped like a component (a tool result) stays data.

## Models

`@OpenUIModel` on a struct is a named model: listed like a component, written by name, read by its
parent through a prop of its type; it draws nothing and has no state. `@OpenUIModel(.inline)` is an
inline object, not registered:

`@OpenUIModel struct Series { var name: String; var values: [Double] }` prints
`Series(name: string, values: number[])`; `@OpenUIModel(.inline) struct ImageRef { var src:
String; var alt: String? }` prints `{src: string, alt?: string}`.

Models work in arrays, optionals, records and each other; a named model may hold components and
`OpenUIChildren`, an inline object may not. A model cannot be the root or a tool's or action's data
(use inline objects). Existing `Codable` structs can take `@OpenUIModel(.inline)` (Codable is not
used); a struct from another package needs a mirror. A component or named model may hold itself
(`var replies: [Comment]`, a tree); an inline object or a union may not (it is written out in full
where it is used), and the macro says so.

## Functions

```swift
/// Join amount and currency.
@OpenUIFunction
struct FormatPrice {                  // @FormatPrice(amount: number, currency: string) → string
    var amount: Double; var currency: String
    nonisolated func callAsFunction() -> String { "\(currency) \(OpenUIValue.number(amount).displayString)" }
}
```

The model writes `@FormatPrice(6120, "INR")`, which gives `INR 6120` (Swift's `"\(amount)"` writes `6120.0`). Params and results take the prop types; wrong
arguments give null; a throw gives null and is reported as `runtime-error` (`@FormatPrice threw: <message>`); a name clashing with a built-in is a compile error. Functions run
while the program is evaluated, outside the main actor, so `callAsFunction` is `nonisolated`.

## Tools

```swift
/// Search flights between two airports.
@OpenUITool(returns: [Flight].self)
struct SearchFlights { var from: String; var to: String; var date: String? }   // Flight: an inline model
```

- The name is the type's in snake_case (`search_flights`), or `@OpenUIName`. The `///` comments
  are the descriptions in the spec's schemas. Leave out `returns:` for no result (its result type
  is `OpenUINoResult`).
- Register it (`tools: [SearchFlights.self]`): the spec lists it as a lang-core `ToolSpec`
  (`{name, description, inputSchema, outputSchema}`).
- Answer it with `.openUITool(SearchFlights.self) { args in try await api.flights(...) }`. A
  dynamic set (an MCP server's) is `.openUITools(provider)` with an `OpenUIToolProvider`
  (`OpenUITools(["name": { args in ... }])` is the function-map form); throw
  `OpenUIToolNotFound(name:available:)` for an unknown name (`available` becomes the hint).
- Calls run on the main actor. A throw is `tool-error`; with a tool handler or provider attached, a
  name nothing answers is `tool-not-found` when the model calls it. With none attached (react-lang
  without a `toolProvider`), queries keep their defaults and nothing is reported. A mutation runs to the end even if the message goes
  away; the rest of its plan does not.
- Results are cached per message by tool name and arguments; a new closure or provider value on a
  redraw refetches nothing. Queries run after the stream ends, on the turn after the message is
  drawn (react-lang's effect): until then a query reads null (not its defaults), and loading is
  false until the fetch starts. While a query loads the message is dimmed under a spinner; a
  failed query shows its defaults. Refresh intervals are at least 1 s.
- IDs are best strings: JSON numbers lose precision above 2^53.

## Loading and failure UI around the message

A trailing closure is react-lang's `<Renderer>{children}</Renderer>`: compose the message with your
own UI from the query state (`useRendererQuery()`). The slots stack in a leading `VStack`.

```swift
OpenUIView(text, isStreaming: isStreaming) { scope in
    if !scope.query.errors.isEmpty {
        Button(scope.query.isRetrying ? "Retrying" : "Retry") { scope.query.retry() }
            .disabled(scope.query.isLoading)
    }
    scope.content
}
```

- `scope.query` is `OpenUIQueryState`, the same value as `@Environment(\.openUIQuery)`.
- `scope.content` (`OpenUIContent`, react-lang `Renderer.Content`): dimmed while a query loads; hidden while one has failed,
  but kept mounted with its state.
- `scope.defaultContent` (`OpenUIDefaultContent`, react-lang `Renderer.DefaultContent`) is what `OpenUIView` shows without a closure:
  dimmed under a spinner while a query loads; a failed query shows its defaults.

## The library

```swift
enum AppLibrary {
    static let library = OpenUILibrary(
        root: Screen.self,
        components: [Screen.self, FlightCard.self, Series.self, LineChart.self],
        componentGroups: [OpenUIGroup("Travel", [Screen.self, FlightCard.self], notes: ["- Show flights as FlightCard."])],
        functions: [FormatPrice.self], actions: [CopyToClipboard.self], tools: [SearchFlights.self])
}
```

- react-lang `createLibrary`: lists are in prompt order; build it once. Register every component
  and named model the prompt may use. The root is any registered type, a model too (it draws
  nothing, as a react root whose renderer returns null). Groups are kept as written: two groups
  with one name print two headings, and a component listed twice prints under the first.
- It does not throw: a wrong definition is a programming mistake and stops the app with
  `preconditionFailure("OpenUILibrary: <reason>")`, so `static let library = ...` needs no
  `do`/`catch`. Wrong definitions: a component or tool registered twice, a prop naming an
  unregistered type, a root missing from `components`, a group naming an unknown component, a function or action
  name clashing with a built-in or another name, or a tool, action or function taking or returning
  a component or an action.
- `library.extend(components:componentGroups:functions:actions:tools:)` adds to a library and
  keeps its root; it stops the app the same way, also for a name already present (react-lang
  `add`). Its groups follow the library's own as written, a group with an existing name too.
  Notes print as written: start each with `- `.
- `try OpenUILibrary.validated(...)` and `try library.validatedExtend(...)` take the same
  parameters and throw `OpenUILibraryError` with the reason instead: for tests and for libraries
  assembled at run time.

## Spec export and backend

`library.componentNames` lists every component name in spec order; `library.component(named:)` gives a component's `name` and `props` in schema order (react-lang `library.components[name]`).

`library.specJSON` is what the backend builds the prompt from. Keep it in a committed file with
one unit test (the iOS code runs only in the simulator, so a test is what runs it on your Mac):

```swift
import OpenUI
import XCTest
@testable import MyApp

final class OpenUISpecTests: XCTestCase {
    @MainActor func testSpec() throws {
        try OpenUI.checkSpec(AppLibrary.library)  // openui-spec.json next to this file
    }
}
```

The first run writes `openui-spec.json`. After that the test passes while the library matches the
file, and fails when a component changed, so a stale spec fails CI. To write the new spec, run the
test with `OPENUI_UPDATE_SPEC=1` and commit the file:

```sh
# an app project (xcodebuild forwards only TEST_RUNNER_-prefixed variables to the simulator)
TEST_RUNNER_OPENUI_UPDATE_SPEC=1 xcodebuild test -scheme MyApp \
  -destination 'platform=iOS Simulator,name=iPhone 17' -only-testing:MyAppTests/OpenUISpecTests
# a Swift package
OPENUI_UPDATE_SPEC=1 swift test --filter OpenUISpecTests
```

`checkSpec(_:at:)` takes another path; `OpenUI.exportSpec(_:to:)` writes the file every time.

On the backend, build the system prompt with lang-core (`@openuidev/lang-core`):

```ts
import { readFileSync } from "node:fs";
import { generateSystemPrompt } from "@openuidev/lang-core";

const spec = JSON.parse(readFileSync("openui-spec.json", "utf8"));
const systemPrompt = generateSystemPrompt({
  library: spec,
  promptOptions: { tools: spec.tools ?? [] },
});
```

- `spec.tools` lists the library's `@OpenUITool`s as lang-core `ToolSpec`s
  (`{name, description, inputSchema, outputSchema}`). The spec has no `tools` key when the
  library has none.
- `promptOptions.tools` replaces the spec's tools. To add tools the backend runs itself, list
  both: `tools: [...(spec.tools ?? []), ...serverTools]`.
Stream pure OpenUI Lang back (no prose, no code fences); if the backend runs its own tools, hold
back a round's text until it ends without a tool call. When `.onOpenUIAction` gets
`.continueConversation`, send its message (and the submitted form) as the next user turn.

## Snapshots and widgets

`OpenUIView` is in `OpenUIApp`, which a widget extension does not link. A widget, or any host
that draws a finished message once, links `OpenUI` and draws a snapshot:

```swift
let snapshot = OpenUISnapshot(library: AppLibrary.library, source: text, state: state)
OpenUISnapshotView(snapshot)
```

- `OpenUISnapshot(library:source:state:onAction:onError:)` is `@MainActor`. It parses and evaluates
  the whole source synchronously; queries, fetches and plan tasks do not run. `snapshot.state`,
  `snapshot.errors` and `snapshot.hasRoot` are ready when the initializer returns.
- `OpenUISnapshotView(snapshot)` draws it, complete in its first frame. A trailing closure takes
  the same `OpenUIViewScope` as `OpenUIView`'s.
- Presses: `.openUIPressDelivery(_:)` sets how a press is delivered. The default, `.closure`, runs
  it in the view (a live app). A snapshot host passes `.view { request, label in ... }` and returns
  the view for each press, such as a WidgetKit `Button(intent:)`.
- `request` is a `PressRequest` (`OpenUIPressRequest`): an `ElementAddress` (the route from the
  root to the pressed component) and a `kind`, `.action(...)` for an action press or `.write(...)`
  for a field write. Both types are `Codable` and live in `OpenUILang`. `request.encoded` is a JSON
  string to carry in the intent; `try PressRequest(encoded:)` reads it back. The host resolves the
  address and action on its current tree (`ElementNode.element(at:)`, `action(at:)`).
- In your own component, draw a control with `OpenUIPressButton(trigger.press(label, action)) { ... }`
  (`trigger` is `\.openUITrigger`): it runs the press locally or hands the host its request,
  following the delivery. A press without a request draws an inert button under `.view`.

```swift
import AppIntents
import OpenUI
import SwiftUI

struct PressIntent: AppIntent {
    static let title: LocalizedStringResource = "Press"
    @Parameter(title: "Press") var press: String
    init() {}
    init(press: String) { self.press = press }

    func perform() async throws -> some IntentResult {
        let request = try PressRequest(encoded: press)
        // Resolve request.address and request.kind on the current tree, store the result,
        // and reload the widget's timeline.
        return .result()
    }
}

struct WidgetMessage: View {
    var source: String
    var state: OpenUIState

    var body: some View {
        OpenUISnapshotView(OpenUISnapshot(library: AppLibrary.library, source: source, state: state))
            .openUIPressDelivery(.view { request, label in
                AnyView(Button(intent: PressIntent(press: request.encoded)) { label })
            })
    }
}
```

[DynamicWidgetKit](https://github.com/winstondu/DynamicWidgetKit) is a widget host built this way.

## OpenUILang (the parser)

The `OpenUILang` product is the parser and headless runtime alone, for a headless client or
another UI toolkit (Foundation only, every public type `Sendable`):

```swift
let library = try Library(json: LangText(libraryJSON))
var stream = library.stream()
var result = stream.push("root = Stack([Input(\"name\", \"Your name\", \"text\", {}, $name)])\n")
result = stream.finish()
var store = Store()
store.initialize(defaults: result.stateDeclarations, persisted: .empty)
let ctx = EvaluationContext(state: store.snapshot, reportError: { print($0.message) })
let tree = result.evaluateRoot(ctx)              // ElementNode? with evaluated props
let merged = mergeStatements(LangText(currentSource), LangText(patch)).string // an edit (Strings); a cut-off last statement is skipped
```

A `$binding` prop is written with `result.setValue(binding, to:, ctx)`; `.set` steps carry
`valueAST` for `result.evaluate`; `result.toQueryNode(info, ctx)` gives a tool call and its
`cacheKey`; `validate(value, parseStructuredRules(rules))` checks form rules. The deviations from
lang-core are listed in `Sources/OpenUILang/Provenance.swift`. `Tests/OpenUILangTests` runs this.

## Errors and limits

`.onOpenUIError { errors in ... }` gets every problem as `OpenUIError` (`code`, `message`, `hint`,
`component`, `path`, `toolName`, `source`, `statementId`, `severity`), published when the list changes and after the stream ends; an
empty list clears it. Send the list to the model to repair its reply, or log it. Codes include
`unknown-component`, `missing-required`, `type-mismatch`, `runtime-error`, `tool-not-found`,
`tool-error`, `depth-limit` and `size-limit`.

```swift
OpenUIView(text, isStreaming: isStreaming)
    .onOpenUIError { errors in
        for error in errors { print(error.code, error.message, error.hint ?? "") }
    }
```

Model output is untrusted; what does not fit is cut and reported: nesting deeper than 128 levels
(`depth-limit`), text beyond 1 MiB, more than 10,000 components and values drawn as children
per message (data a component reads itself does not count),
evaluation past 1,000,000 steps or 4,194,304 UTF-16 units of built strings, more than 200,000
values searched for components in data props, more than 20 polling
queries (later ones are fetched once) (`size-limit`). A query's refresh interval is held between 1 s
and 2,147,483 s (about 24.8 days, the browser timer limit); a negative or non-number one does not
poll (`runtime-error`). A statement used twice is one shared value,
so a few lines can stand for exponentially many values: comparing them visits each shared part
once, and `json()` (and a query's cache key) writes the values past 4,194,304 UTF-16 units as
`null`. Tool results are data, never components or bindings.

## v1 gaps

- Your own field cannot go in react-ui's Form or FormControl (their signatures list the built-in
  inputs); use it on its own or in an `OpenUIForm`.
- `extend` never replaces a component; `override` comes later.

### Differences from react-lang 1.3

- `onStateUpdate` fires once per field edit (react-lang twice); a stored default fires none and
  has no `componentType`.
- A field's literal value is stored and submitted (react-ui Input only shows it).
- Plans and fetches go on when the message is replaced (as react-lang); they stop when its view is really gone (its state
  is released, as react-lang's unmount: a mutation in flight completes, the steps after it do not
  run). A view that is only off screen (another tab, under a navigation push, scrolled out of a lazy
  list) stays alive: its plans, fetches and mutation results go on, and only polling pauses until
  it is shown again.
- Names are own keys (`constructor`, `__proto__` are ordinary); no `render-error` (views cannot
  throw); a field in a lazy container that was never drawn is not validated; no `prompt()` (the backend builds it); the
  resource limits are native; `mcp-error` is never reported.

## The same on iOS/Android

The Android SDK reads the same declarations from Kotlin and exports the same spec. What differs:

- A component is a `@Composable` function, so the build generates a `<Name>Component` handle
  (`FlightCardComponent`) for props, union cases and registration; Swift uses the type itself.
- Kotlin defaults must be constants (else write `= null` and default in the body).
- An enum value is the entry name (Swift raw values can spell `"16:9"`).
- Tool data are plain data classes; Swift's are `@OpenUIModel(.inline)` structs.
- Android generates one object per module listing what it annotates
  (`OpenUILibrary(AppOpenUI, root = ScreenComponent)`); Swift lists the types.
- `@OpenUIName` goes in the same places (Kotlin also names an enum entry's wire value).

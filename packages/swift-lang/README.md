# OpenUI for SwiftUI

Render the interfaces a model writes, natively, while it streams them. The model replies in OpenUI
Lang (`root = Stack([...])`); this package parses each partial reply, runs its state, forms, actions
and tool queries, draws it with the components of a library, and tells you what the user did. It
follows `@openuidev/react-lang` 1.2. iOS 17+, macOS 14+, Swift 6.2 (Xcode 26+). Version 0.0.1.

This package (`packages/swift-lang`) has the parser and the runtime. The components come from a
library: your own `@OpenUIComponent`s, or a component library package built on `OpenUIRuntime`.

| Product | What |
| --- | --- |
| `OpenUI` | the SwiftUI runtime and the macros (apps link this) |
| `OpenUILang` | the OpenUI Lang parser and headless runtime, no dependencies |
| `OpenUIRuntime` | the `OpenUI` module without the macro plugin, for component libraries written with the builder API |
| `OpenUIExportSpec` | the `openui-export-spec` command plugin, which writes a library's spec JSON |

The developer API matches the Android SDK's: one attribute per concept, and a library that exports
the same spec, so a component produces the same prompt on both.

Sections: Install · Quick start · The four kinds · Components and props · Actions · Two-way values ·
Forms · Children and unions · Models · Functions · Tools · The library · Rendering · Spec export and
backend · Errors · v1 gaps · The same on iOS/Android. The Android SDK's README has the same sections
and the same example components (the shared fixture's: `Screen`, `FlightCard`, `Series`,
`LineChart`, `TabItem`, `Tabs`, `Row`, `SeatPicker`, `PassengerCount`, `CopyToClipboard`,
`FormatPrice`, `search_flights`), and both libraries export the same spec and prompt
(`Tests/SharedFixtureTests`).

## Install

The repository's root `Package.swift` exposes this package's products, so the repository URL
installs it:

```swift
dependencies: [
    .package(url: "https://github.com/thesysdev/openui", branch: "main"),
],
// target dependencies:
.product(name: "OpenUI", package: "openui"),
```

In Xcode: File > Add Package Dependencies, enter the URL and pick the branch `main`. Releases will
use version tags.

To work on the SDK itself, add the package by path instead:

```swift
dependencies: [
    .package(path: "../openui/packages/swift-lang"),
],
// target dependencies:
.product(name: "OpenUI", package: "swift-lang"),
```

### Build cost

The macros are a compiler plugin built from swift-syntax and run by the compiler. None of it ships
in your app. Xcode and SwiftPM use Apple's prebuilt swift-syntax for the versions this package
accepts (600 up to, not including, 700; Xcode 27.2 resolves 604.0.0, which has a prebuilt), so the
plugin itself takes a few seconds to build. Measured on Xcode 27.2, Apple silicon:

| Build | Builder components only | With the macros |
| --- | --- | --- |
| iOS app (Xcode, simulator, two architectures), clean Debug | 25.8 s | 26.7 s |
| iOS app (Xcode), clean Release | 48.6 s | 55.0 s |
| macOS executable (SwiftPM), clean debug | 13.4 s, 10.8 s | 14.7 s, 12.3 s |
| macOS executable (SwiftPM), clean release | 30.4 s, 30.5 s | 33.9 s, 33.4 s |
| Edit one component file and rebuild, debug / release | 3.0 / 2.7 s | 2.8 / 2.7 s |

A typed component adds the same code as the builder component it expands to (under 1 KB); the
typed layer and setup modifiers add about 170 KB to a stripped arm64 app.

If another package in your app pins a swift-syntax version Apple publishes no prebuilt for, or you
build the `OpenUI` library product on its own with `swift build -c release --product OpenUI`,
swift-syntax is compiled from source: about 2 minutes more on a clean release build.

Known build warnings: compiling the `OpenUI` module prints "external macro implementation type
'OpenUIMacros.…' could not be found …; plugin for module 'OpenUIMacros' not found" for each macro
declaration. It is harmless: your own targets load the plugin, and the macros expand there.

### Build and test

```sh
swift build
swift test
```

The tests cover the parser quick start, the library and spec rules, the macro expansions and
diagnostics, the macros under main-actor default isolation (`Tests/DefaultIsolationTests`), this
package's source layout, the shared cross-platform fixture (`Tests/SharedFixtureTests`), and that
the repository's root `Package.swift` exposes this package's products. The prompt half of the shared fixture runs lang-core in Node: it
uses this repository's `packages/react-lang` once `pnpm install` and its build ran (or the
`package.json` named by `OPENUI_REACT_LANG_PACKAGE_JSON`), and is skipped otherwise.

## Quick start

Create a library of your components, then render a reply with it:

```swift
import OpenUI
import SwiftUI

/// A flight between two airports.
@OpenUIComponent
struct FlightCard: View {
    var from: String
    var to: String
    var price: Double?
    var cabin: Cabin = .economy
    var onBook: OpenUIActionPlan?
    var body: some View {
        Button("\(from) → \(to)") { onBook?() }
    }
}

enum Cabin: String, OpenUIChoice { case economy, business, premiumEconomy = "premium-economy" }

/// A screen.
@OpenUIComponent
struct Screen: View {
    var title: String
    var children: [FlightCard]
    var body: some View {
        VStack { Text(title); ForEach(children.indices, id: \.self) { children[$0] } }
    }
}

let library = OpenUILibrary(root: Screen.self, components: [Screen.self, FlightCard.self])

struct Reply: View {
    var text: String              // the model's OpenUI Lang so far
    var isStreaming: Bool
    var body: some View {
        OpenUIView(text, isStreaming: isStreaming)
            .openUILibrary(library)
            .onOpenUIAction { event in print(event.humanFriendlyMessage) }
    }
}
```

The prompt lists `Screen(title: string, children: FlightCard[])` and `FlightCard(from: string, to:
string, price?: number, cabin?: "economy" | "business" | "premium-economy", onBook?:
ActionExpression)`; the model replies `root = Screen("Flights", [FlightCard("DEL", "GOI", 6120)])`.
To add your components to another library, extend it: `otherLibrary.extend(components:
[FlightCard.self])` ("The library").

A complete chat app: it posts the conversation to your backend, streams the reply into a message,
draws each reply with `OpenUIView` in a `List`, sends a button's message (with the submitted form)
as the next turn, and saves every message with its state. It draws with the `library` above; the
backend is described in "Spec export and backend".

```swift
import Foundation
import Observation
import OpenUI
import SwiftUI

/// One chat message. An assistant message's text is OpenUI Lang; `state` holds what the user did
/// in its UI (form values, `$variables`).
struct ChatMessage: Identifiable {
    enum Role: String, Codable { case user, assistant }

    let id: UUID
    let role: Role
    var text: String
    var isStreaming = false
    var state = OpenUIState([:])
}

/// The conversation: sends it to the backend, streams the reply into a new message, and saves
/// every message with its state so the UI comes back as the user left it.
@MainActor @Observable
final class ChatModel {
    var messages: [ChatMessage] = []
    var problem: String?
    private let backend: URL
    private let file = URL.applicationSupportDirectory.appending(path: "ChatSample/messages.json")

    init(backend: URL) {
        self.backend = backend
        load()
    }

    func send(_ text: String) {
        guard !text.isEmpty, messages.last?.isStreaming != true else { return }
        messages.append(ChatMessage(id: UUID(), role: .user, text: text))
        let reply = ChatMessage(id: UUID(), role: .assistant, text: "", isStreaming: true)
        messages.append(reply)
        Task { await stream(into: reply.id) }
    }

    /// A button in a reply asked to continue the chat: its message, and the submitted form's values.
    func send(_ event: OpenUIActionEvent) {
        guard let formName = event.formName, let form = event.formState?[formName] else { return send(event.humanFriendlyMessage) }
        send(event.humanFriendlyMessage + "\n\nForm \(formName): \(form.jsonString)")
    }

    /// Server-Sent Events, one JSON object per `data:` line: `{"delta": "..."}`, `{"done": true}` or
    /// `{"error": "..."}`.
    private func stream(into id: UUID) async {
        struct Frame: Decodable { let delta: String?; let done: Bool?; let error: String? }
        defer { update(id) { $0.isStreaming = false }; save() }
        do {
            var request = URLRequest(url: backend)
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            let turns = messages.filter { $0.id != id }.map { ["role": $0.role.rawValue, "content": $0.text] }
            request.httpBody = try JSONEncoder().encode(["messages": turns])
            let (bytes, response) = try await URLSession.shared.bytes(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            guard (200..<300).contains(status) else { throw URLError(.badServerResponse, userInfo: ["status": status]) }
            for try await line in bytes.lines where line.hasPrefix("data:") {
                let frame = try JSONDecoder().decode(Frame.self, from: Data(line.dropFirst(5).utf8))
                if let delta = frame.delta { update(id) { $0.text += delta } }
                if let error = frame.error { problem = error }
                if frame.done == true || frame.error != nil { break }
            }
        } catch {
            problem = error.localizedDescription
        }
    }

    private func update(_ id: UUID, _ change: (inout ChatMessage) -> Void) {
        if let i = messages.firstIndex(where: { $0.id == id }) { change(&messages[i]) }
    }

    // MARK: Persistence

    private struct Saved: Codable { let id: UUID; let role: ChatMessage.Role; let text: String; let state: String }

    func save() {
        let saved = messages.map { Saved(id: $0.id, role: $0.role, text: $0.text, state: $0.state.json) }
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? JSONEncoder().encode(saved).write(to: file, options: .atomic)
    }

    private func load() {
        guard let data = try? Data(contentsOf: file), let saved = try? JSONDecoder().decode([Saved].self, from: data) else { return }
        messages = saved.map { ChatMessage(id: $0.id, role: $0.role, text: $0.text, state: (try? OpenUIState(json: $0.state)) ?? OpenUIState([:])) }
    }
}

struct ChatView: View {
    @Bindable var model: ChatModel
    @State private var draft = ""
    @FocusState private var typing: Bool

    var body: some View {
        VStack {
            ScrollViewReader { proxy in
                List($model.messages) { $message in
                    if message.role == .user {
                        Text(message.text).bold()
                    } else {
                        OpenUIView(message.text, isStreaming: message.isStreaming, state: $message.state)
                            .openUILibrary(library)                          // the components the model may use
                            .onOpenUIAction { event in
                                if case .continueConversation = event { model.send(event) }
                            }
                            .onChange(of: message.state) { model.save() }   // every user change
                    }
                }
                .defaultScrollAnchor(.bottom)                                // opens at the newest message
                .onChange(of: model.messages.last?.text) {                   // a new message, or streamed text
                    if let last = model.messages.last { proxy.scrollTo(last.id, anchor: .bottom) }
                }
            }
            if let problem = model.problem { Text(problem).foregroundStyle(.red) }
            HStack {
                TextField("Message", text: $draft).focused($typing).onSubmit(submit)
                Button("Send", action: submit)
            }
            .padding()
        }
    }

    private func submit() {
        model.send(draft)
        draft = ""
        typing = false                                                       // dismisses the keyboard
    }
}

@main
struct ChatSampleApp: App {
    @State private var model = ChatModel(backend: URL(string: "http://127.0.0.1:8787/chat")!)

    var body: some Scene {
        WindowGroup { ChatView(model: model) }
    }
}
```

- **Streaming.** Give `OpenUIView` the growing text on every chunk and `isStreaming: false` when
  the reply ends. While it streams, controls are disabled and errors are held back. Pass the text
  straight in; do not forward it through `.onChange` (SwiftUI drops repeated `onChange` actions in
  one frame).
- **Modifiers go on each `OpenUIView`:** `.openUILibrary`, `.openUITool`, `.onOpenUIAction`,
  `.onOpenUIError`, `.tint`. They are environment values, so a container above the view works too,
  but writing them on the view keeps each message's setup in one place. Without `.openUILibrary`
  the view draws a one-line setup error: OpenUI ships no components.
- **State lives in your message.** `state:` is the message's state (form values, `$variables`):
  every user change writes the binding, and setting it restores a saved state. Because the message
  owns it, a `List` that recreates its rows keeps what the user entered; save it with `state.json`
  and restore it with `OpenUIState(json:)`, as the sample does.
- **Links** (`@OpenUrl`, markdown links) never reach `.onOpenUIAction`: they open through SwiftUI's
  `openURL`, http and https only ("Rendering").
- **Swift 6 and Xcode 26 defaults.** New app targets build with main-actor default isolation; the
  macros' expansions compile there. The one thing to write yourself is `nonisolated` on a library
  function's `callAsFunction()` ("Functions").

### OpenUI Lang in five minutes

The model's reply is a program: one statement per line, `name = expression`. `root` is what is
drawn; the other names are references the model fills in as it streams, so the UI appears piece
by piece.

```
$count = 0                                                      // a state variable and its first value
root = Stack([title, counter, buttons])                         // the root component
title = TextContent("Counter", "large-heavy")                   // a component: positional arguments
counter = TextContent("Count: " + $count)                       // expressions: + - * / == ? : && ||
buttons = Buttons([add, ask])
add = Button("Add one", @Set($count, $count + 1), "secondary")  // a step: change state
ask = Button("Ask", Action([@ToAssistant("What next?")]), "primary")
```

- **Components** are called with their props in declaration order (`TextContent(text, size)`);
  optional props at the end may be left out. `[a, b]` is an array, `{key: value}` an object.
- **`$variables`** hold state. A prop marked `$binding` in a signature (`value?: $binding<string>`)
  reads and writes the variable: `Input("q", "Search", "text", {}, $query)`.
- **Actions.** A button takes one step or `Action([steps])`, run in order:
  `@ToAssistant(message, context?)` continues the conversation (your `.onOpenUIAction` gets it),
  `@OpenUrl(url)` opens a link, `@Set($var, value)` and `@Reset($var)` change state,
  `@Run(mutation)` runs a `Mutation`, and `@YourAction(...)` is a library action.
- **Data from your app.** `rows = Query("list_tickets", {status: $status}, {rows: []})` calls your
  tool (`.openUITool`) with the arguments and shows the defaults until it answers; it refetches
  when `$status` changes. `save = Mutation("create_ticket", {title: $title})` runs only from
  `@Run(save)`. Built-in functions work on the results: `@Count`, `@Sum`, `@Filter`, `@Sort`,
  `@Each`, ...
- **Forms.** `Form(name, buttons, fields)` holds `FormControl(label, input)` fields; a primary
  button validates the form before its action runs, and the action's event carries the form's
  values ("Forms").
- **Conditions.** `$tab == "a" ? Card([...]) : null` shows or hides a part.

The full rules (and your components' signatures) are in the system prompt the backend builds from
your library's spec ("Spec export and backend").

## The four kinds

| Kind | Prompt | Swift | Android |
| --- | --- | --- | --- |
| Component: draws itself | `FlightCard(from: string, to: string)` | `@OpenUIComponent struct FlightCard: View` | `@OpenUIComponent @Composable fun FlightCard(...)` |
| Model: named data its parent reads | `Series(name: string, values: number[])`, listed like a component; the model writes `Series("a", [1])` | `@OpenUIModel struct Series` | `@OpenUIModel data class Series(...)` |
| Inline object | `{src: string, alt?: string}` | `@OpenUIModel(.inline) struct ImageRef` | a plain `data class ImageRef(...)` |
| Union | `string \| {src: string, alt?: string} \| FlightCard` | `@OpenUIModel enum Leading` | `sealed interface Leading` |

- A **component** is a SwiftUI view ("Components and props"). A **model** has no view: a parent with a prop
  of its type (`var series: [Series]`) gets the structs and reads their fields (`series[0].values`),
  as react-ui's charts read `Series`. A model may hold `OpenUIChildren` and component types (a
  `TabItem(label: String, content: [TabContent])` whose Tabs draws the content).
- Components and models are registered in the library (`components:`), appear in the prompt's
  component list and in groups; the root is a component. Inline objects and unions are not
  registered: they print where they are used. Tool and action data are inline objects
  ("Models", "Children and unions").

## Components and props

A component is a SwiftUI view with one attribute. Its stored properties are what the model fills in,
in order:

```swift
/// A flight between two airports.               ← the description the model reads
@OpenUIComponent
struct FlightCard: View {
    /// The airport the flight leaves from.       ← the prop's description
    var from: String                              // required: the model must write it
    var to: String
    var price: Double?                            // optional
    var cabin: Cabin = .economy                   // optional, a choice; .economy when the model leaves it out
    var onBook: OpenUIActionPlan?                 // the model's action; nil when it wrote none
    @Environment(\.openUIColors) private var colors  // not a prop

    var body: some View {
        HStack {
            Text("\(from) → \(to)").font(.headline)
            Spacer()
            Button("Book") { onBook?() }.disabled(onBook?.isRunning ?? false)
        }
    }
}

enum Cabin: String, OpenUIChoice { case economy, business, premiumEconomy = "premium-economy" }
```

The prompt has `FlightCard(from: string, to: string, price?: number, cabin?: "economy" | "business" |
"premium-economy", onBook?: ActionExpression) — A flight between two airports.`
`FlightCard(from: "DEL", to: "GOI")` is still a plain view, so previews work.

| You write | The model sees |
| --- | --- |
| `var title: String`, `Bool`, `Int`, `Double` (`Float`, `CGFloat`) | `title: string`, `boolean`, `number` (required) |
| `var max: Int = 5`, `var label: String?` | `max?: number` (default 5), `label?: string` |
| `var size: Size = .medium` with `enum Size: String, OpenUIChoice { case small, medium }` | `size?: "small" \| "medium"` (the raw values) |
| `var stars: Stars` with `enum Stars: Int, OpenUIChoice { case one = 1, two }` | `stars: 1 \| 2` |
| `var tags: [String]`, `var flags: [String: Bool]` | `tags: string[]`, `flags: Record<string, boolean>` |
| `var image: ImageRef` (an `@OpenUIModel(.inline)` struct) | `image: {src: string, alt?: string}` |
| `var series: [Series]` (an `@OpenUIModel` struct: a named model) | `series: Series[]` |
| `var leading: Leading` (an `@OpenUIModel` enum) | `leading: string \| {src: string, alt?: string} \| FlightCard` |
| `var flights: [FlightCard]` (a component type) | `flights: FlightCard[]` |
| `var content: OpenUIChildren` | `content: any[]` (any components) |
| `var onBook: OpenUIActionPlan?` | `onBook?: ActionExpression` |
| `@OpenUIBinding var count: Int`, `@OpenUIBinding var on: Bool?` | `count: $binding<number>`, `on?: $binding<boolean>` ("Two-way values") |
| `var data: OpenUIValue?` | `data?: any` (any JSON) |

- **Order matters:** properties are the arguments in the order the model writes them. Add new ones
  at the end. Any order of required and optional props is allowed.
- **`///` comments are prompt text:** the summary paragraph (up to the first blank line or `- `
  item) of the struct's and each property's doc comment is sent with every request.
- **Optional** means the type is optional or the property has an initial value; required means
  neither. A two-way prop is the exception: it is optional only when its type is optional
  ("Two-way values"). Optional props are `nil`
  until they arrive; strings grow while the message streams. A component is drawn once its
  required props arrived; its controls are disabled while the message streams.
- **Choices:** the value is the case's raw value exactly as written (`premiumEconomy =
  "premium-economy"`); no transform.
- **Not props:** `@State`, `@Environment` and other wrapped properties, `private` properties with a
  value, computed properties, `static` and `let` constants with a value.
- **Compile errors, naming the fix:** a closure (`(() -> Void)?`: an action is
  `OpenUIActionPlan?`, children are `OpenUIChildren`), `@Binding` (use `@OpenUIBinding`, with a
  fix-it), `@ViewBuilder` content or a generic `struct Panel<Content: View>` (use
  `var content: OpenUIChildren`), types the model cannot write (`Date` → a String ISO date, `URL` →
  String), a wrapped property that needs a value and has none (`@ObservedObject var store: Store`,
  `@Bindable var model: Model`: the component is built from the model's props alone, so read it
  from the environment or give it a value).
- **Your own prop type:** conform it to `OpenUIPropValue` with its prop type, how a value decodes
  (`init?(openUIValue:)`) and how it encodes (`openUIValue`); nothing is defaulted, so a
  conformance cannot silently decode nothing. Most types are better as `@OpenUIModel`.
- **A value of the wrong type** (from a `$variable` or a tool) is not used and is reported as
  `type-mismatch`; a missing required prop as `missing-required`. An `Int` written as 2.6 is read
  as 3 and reported as a `type-mismatch` warning.
- **Keyword names** work with backticks: `` var `default`: String `` is the prop `default`
  (`` var `in`: Double `` in a function is the param `in`).

### Names: `@OpenUIName`

Without it the model sees the Swift name, and types print inline (react's default).
`@OpenUIName("x")` gives the name the model sees exactly; its argument is required and must be a
name the model can write (a letter or `_`, then letters, digits or `_`), a compile error otherwise.

| Where `@OpenUIName("x")` goes | What changes |
| --- | --- |
| `@OpenUIName("Text") @OpenUIComponent struct OIUText: View` | the component's name (`Text(...)`): the type name can avoid SwiftUI's `Text` |
| `@OpenUIName("Series") @OpenUIModel struct ChartSeries` | a named model's name |
| `@OpenUIName("Range") @OpenUIFunction struct RangeOf` | the name the model calls: `@Range(...)`, so the type name can avoid Swift's `Range` (the same on `@OpenUIAction`) |
| `@OpenUIName("find_flights") @OpenUITool struct SearchFlights` | the tool's name instead of the snake_case one (`search_flights`); a tool name may also hold `.` and `-` |
| `@OpenUIName("body") var bodyText: String?` (a prop, or a param of an action, function or tool) | the prop's name: `body`, which a View cannot have; the model writes it by position as usual |
| `@OpenUIName("Img") @OpenUIModel(.inline) struct Picture` | the type prints as `Img` instead of `{src: string}` (lang-core `tagSchemaId`); the spec holds it once in `$defs.Img` |
| `@OpenUIName("Length") @OpenUIModel enum Length { case number(Double); case text(String) }` | the union prints as `Length` instead of `number \| string` |
| `@OpenUIName("Color") @OpenUIModel enum Shade: String, OpenUIChoice` | the choice prints as `Color` instead of `"red" \| "blue"` (a choice takes `@OpenUIModel` with the name: an attribute that also goes on properties cannot add members to a type in Swift) |
| `@OpenUIName("Node") @OpenUIModel enum Node { case entry(OpenUIEntry) }` | a named children type: `var children: [Node]` prints `children: Node[]` (lang-core `tagSchemaId(z.any(), "Node")`); each `Node` is a component or a text |

- A choice's wire values are its cases' raw values (`case premiumEconomy = "premium-economy"`), not
  `@OpenUIName`.
- Names are unique: two props with one name are a compile error; two different types with one name,
  or a type named like a component, stop the library.

## Actions

An action prop is `OpenUIActionPlan?` (react-lang `ActionExpression`: any action the model writes,
`@ToAssistant`, `@OpenUrl`, `@Set`, `@Reset`, `@Run`, a library action, or `Action([...])` of
several). Call it from your control (`onBook?()` in `FlightCard`, on the main actor); `isRunning` is
true while the plan waits on a mutation. Plain closures are never actions (a compile error).

Your own button can also run a press as react-ui Button does (`triggerAction`), with the trigger in
the environment:

```swift
@Environment(\.openUITrigger) private var trigger
@Environment(\.openUIIsStreaming) private var isStreaming   // react-lang useIsStreaming
// in body:
Button("Book") { trigger("Book", onBook) }.disabled(isStreaming)
```

`trigger(label, action, validateForm: true)`: with no action (the model wrote none) the press
continues the conversation with `label`; first it validates the enclosing form and stops when a
field fails (when there is no action, or the action talks to the assistant, runs a mutation or is a
library action, as react-ui's primary Button). Pass `validateForm: false` for a secondary control.
The event carries the enclosing form's name and state. The trigger is the component's own, also
when a parent draws the component itself (a typed prop or a union case). Outside a message (a
`#Preview`) it runs the action's preview handler: `FlightCard(from: "DEL", to: "GOI", onBook:
OpenUIActionPlan { print("book") })`.

A library action (react-lang `defineAction`) is a struct whose properties are its params:

```swift
/// Copy a text.
@OpenUIAction
struct CopyToClipboard {
    var text: String
}
```

The prompt lists the step `@CopyToClipboard(text: string) — Copy a text.`; the model writes
`@CopyToClipboard("DEL → GOI")` in an action. A struct without properties is an action without
params. Handle it in the app: a typed handler consumes its action, and any other library action
reaches the general handler as `.custom`:

```swift
OpenUIView(text, isStreaming: isStreaming)
    .openUILibrary(library)
    .onOpenUIAction(CopyToClipboard.self) { copy in
        #if os(iOS)
        UIPasteboard.general.string = copy.text
        #endif
    }
    .onOpenUIAction { event in
        switch event {
        case .continueConversation: send(userTurn(for: event))   // @ToAssistant, or a button without an action
        case .custom(let name, let params, _): print(name, params) // a library action without a typed handler
        case .openURL: break                                      // never here: links go to openURL
        }
    }
```

## Two-way values

A prop the model may bind to a `$variable` is `@OpenUIBinding` (react-lang `$binding<T>`):

```swift
/// Count passengers.
@OpenUIComponent
struct PassengerCount: View {
    @OpenUIBinding var count: Int                  // count: $binding<number>

    var body: some View { Stepper("\(count)", value: $count.binding) }
}
```

- The model passes `$passengers` (read and written two-way) or a literal (the first value). The
  type may be a scalar, a choice, an array, a record, `OpenUIValue` or a union:
  `@OpenUIBinding var value: InputValue` with `@OpenUIModel enum InputValue { case text(String);
  case number(Double) }` prints `value: $binding<string | number>` (a union with a scalar or array
  case; it shows that case's empty value until one arrives).
- `count` reads and writes the value; `$count.binding` is a SwiftUI `Binding` for controls;
  `$count` (the `OpenUIBinding`) is what `OpenUIFormField` takes (in a form field, use the
  `field` handle instead of `count`: "Forms").
- **Optional only when the type is optional** (as on Android, where the type is nullable):
  `@OpenUIBinding var count: Int?` is `count?: $binding<number>`, `@OpenUIBinding var count: Int`
  is required. An initial value needs the optional type: `@OpenUIBinding var count: Int? = 1`
  (`count: Int = 1` is a compile error that names this fix).
- The value: the bound `$variable` (while it is still undefined, streaming, the type's empty value:
  `""`, `0`, `false`, `nil`, `[]`, or the property's initial value); with a literal, what the user
  set (kept in the message state under the prop's name, saved and restored with it), else the
  literal.
- **The key is the prop's name**, as react-ui's Modal keeps `open` (`useStateField("open",
  props.open)` stores under `"open"`): two components in one message (or one Form) with the same
  prop name share that value. Bind a `$variable` to keep them apart, or make it a form field with
  its own `name` ("Forms").
- Writes are user changes (`onStateUpdate`); ignored while the message streams. Outside a message
  (a `#Preview`, `PassengerCount(count: 2)`) it keeps local state.

## Forms

A `Form` holds fields; each field stores its value under its name in the form, and a primary
button validates the form before its action runs. The built-in fields take `rules`:

| Rule | Fails when the value |
| --- | --- |
| `required: true` | is empty (no text, no choice, nothing picked) |
| `email: true` | is not an email address |
| `url: true` | is not a URL |
| `numeric: true` | is not a number |
| `min: n`, `max: n` | is a number below `n` / above `n` |
| `minLength: n`, `maxLength: n` | has fewer / more than `n` characters (or items) |
| `pattern: "regex"` | does not match the regular expression |

### Form fields: read through `field`

Your own field (react-lang `useStateField` with `useFormValidation`, as react-ui Input uses them) is
a component with a `name` prop (the field's key in the form), optional `rules`, an `@OpenUIBinding`
value, and its control drawn inside `OpenUIFormField`:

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
                ForEach(seats, id: \.self) { Text($0).tag(Optional($0)) }
            }
            .disabled(!field.enabled)
            Text("Seat: \(field.value ?? "–")")
            if let error = field.error { Text(error).foregroundStyle(.red) }
        }
    }
}
```

The prompt has `SeatPicker(name: string, seats: string[], rules?: {required?: boolean, ...},
value?: $binding<string>)`, the shape of react-ui's Input.

**Inside a form field, read and write the value only through `field`** (`field.value`,
`field.$value`), never through the `@OpenUIBinding` property. That property is the raw input, as
react's `props.value` next to `useStateField(props.name, props.value)`: `OpenUIFormField` resolves
the field's value from it, the form's entry and the message state, so inside a form the two differ.

`field` is one object: `field.value` (read and write), `field.$value` (a SwiftUI `Binding` for the
control), `field.error` (the message to show, nil when valid), `field.enabled` (false while the
message streams) and `field.focusChanged(_:)` (call it from the control's focus: focus clears the
error, leaving validates the value, as react-ui Input's `onFocus` / `onBlur`).

- **The value** follows lang-core `resolveStateField`: the `$variable` when the model bound one;
  else the value stored under `name` in the enclosing form's entry (a literal the model wrote is
  the first value); outside a Form, the value stored under `name` in the message state, saved and
  restored with it. Never view-local state. A stored value of another type reads as the literal.
- **Validation:** while the field is on screen and the message is not streaming, it registers its
  rules with the enclosing form; a primary button validates the registered fields on submit. A
  field that is not on screen is not validated (react does the same). A change clears the error.
- **Several fields in one component:** one `OpenUIFormField` per name and value prop
  (`var departName: String`, `@OpenUIBinding var depart: String?`, ...).
- **A field with no name prop** keys its value by its statement, as react-lang gives components
  `statementId`: `@Environment(\.openUIStatementId) private var statementId` is the statement the
  element was written in (`email = Input("Email")` gives `"email"`; nil for an element written
  inline in another statement and outside a message), so `OpenUIFormField(statementId ?? label,
  value: $value)` and `OpenUIForm(statementId ?? "form")` work without a name prop (OIU's inputs
  fall back to the label the same way).
- Nothing is written while the message, or the element, is still streaming. Outside a message (a
  `#Preview`) the field keeps its own state and shows no error.
- **Validation sees the value the model and the user gave**, not the Swift getter's: an untouched
  `@OpenUIBinding var count: Int` reads as `0` in your view, but `{required: true}` fails on it
  and `{min: 1}` is skipped, as in react (where the value is undefined).
- **An initial value** (`@OpenUIBinding var stars: Int? = 3`) is stored under `name` once the
  message is done, while the model gave no other literal and no `$variable` (react-ui Slider and
  Chips store their `defaultValue`), so an untouched field submits it.
- **v1 gap: your field cannot be used in react-ui's Form or FormControl.** Their signatures list
  the built-in inputs only (`Form(name, buttons, fields?: FormControl[])`, FormControl's `input`),
  so a library with them keeps react-ui's prompt; slots will let you add yours later. Until then use your
  field outside a Form: its value is kept in the message state under its `name`, and a button's
  action event carries the whole state (`event.formState`), or put it in your own form
  (`OpenUIForm`, below). Draw your own label and `field.error`. ("v1 gaps")

### Your own form: OpenUIForm

`OpenUIForm(name) { form in ... }` opens a form around what its block draws, as react-ui's Form does
with its providers: the fields drawn inside (your `OpenUIFormField`s, the built-in inputs, child
components) store their values in the form's entry under `name` and register with its validation,
and `form.submit(label, action)` validates them before it runs the action:

```swift
/// Book seats.
@OpenUIComponent
struct BookingForm: View {         // BookingForm(name: string, seats: SeatPicker[], onSubmit?: ActionExpression)
    var name: String
    var seats: [SeatPicker]
    var onSubmit: OpenUIActionPlan?

    var body: some View {
        OpenUIForm(name) { form in
            ForEach(seats.indices, id: \.self) { seats[$0] }
            Button("Book") { form.submit("Book", onSubmit) }
        }
    }
}
```

- `form.submit(label, action)` is react-ui's primary Button in a Form (the same as
  `trigger(label, action, validateForm: true)` inside it): it validates the fields on screen and
  stops when one fails; then it runs the action, or with no action continues the conversation with
  the label. The event carries `formName` and `formState`.
- **The form is what the block draws** (react-lang FormNameContext, through the environment):
  fields, children and presses (`@Environment(\.openUITrigger)`, built-in Buttons) inside the block
  belong to it; a field the component draws outside the block does not. Several `OpenUIForm`s in
  one component are separate forms; two `BookingForm`s in one card validate and submit separately.
  A form inside another form is its own (react's nearest provider).
- When the form leaves the screen its validation messages go with it.
- Outside a message (a `#Preview`) it draws its content, and `submit` runs the action's preview
  handler (`OpenUIActionPlan { ... }`).

A review form the model may write with a library that has react-ui's Form and inputs:

```
root = Stack([form])
form = Form("review", buttons, [nameField, emailField])
nameField = FormControl("Name", Input("name", "Your name", "text", {required: true, minLength: 2, maxLength: 40}))
emailField = FormControl("Email", Input("email", "you@example.com", "email", {required: true, email: true}))
buttons = Buttons([Button("Send review", Action([@ToAssistant("Here is my review")]), "primary")])
```

When the user presses Send and every rule passes, `.onOpenUIAction` gets
`.continueConversation(message: "Here is my review", ...)` with the form:

- `event.formName` is `"review"`;
- `event.context.fieldValue("email")?.displayString` is the email as text;
- `event.formState?["review"]` is the whole form,
  `{"name":{"value":"Asha"},"email":{"value":"asha@example.com"}}`.

Send the backend the button's message as the user's next turn and add the form's values, so the
model sees what was submitted:

```swift
func userTurn(for event: OpenUIActionEvent) -> String {
    guard let formName = event.formName, let form = event.formState?[formName] else { return event.humanFriendlyMessage }
    return event.humanFriendlyMessage + "\n\nForm \(formName): \(form.jsonString)"
}
```

## Children and unions

`var content: OpenUIChildren` takes any components (react-ui Stack's `any[]`); put
  it in your layout to draw all of them, or go through it as a collection (`count`,
  `content[i]`, `ForEach(content.indices, id: \.self) { content[$0] }`). An exact type
  (`var flight: FlightCard`, `var flights: [FlightCard]`) takes those components only.

On an enum, `@OpenUIModel` makes a union, one case per type, in case order. The prompt prints the
cases as plain `A | B` (lang-core has no discriminator); a value decodes as the first case that
fits. A case holds one value: a component, a value or an object type. Draw the case you get with
`switch`:

```swift
/// A string, an image or a flight.
@OpenUIModel
enum Leading {                       // string | {src: string, alt?: string} | FlightCard
    case text(String)
    case image(ImageRef)
    case flightCard(FlightCard)
}

/// A row with a leading item.
@OpenUIComponent
struct Row: View {
    var leading: Leading
    var title: String
    var body: some View {
        HStack {
            switch leading {
            case .text(let text): Text(text)
            case .image(let image): AsyncImage(url: URL(string: image.src))
            case .flightCard(let card): card          // the case holds the component's struct
            }
            Text(title)
        }
    }
}

/// A screen.
@OpenUIComponent
struct Screen: View {                // Screen(title: string, children: (Tabs | Row | SeatPicker | PassengerCount | FlightCard)[])
    var title: String
    var children: [ScreenItem]
    var body: some View { ... }
}

@OpenUIModel
enum ScreenItem { case tabs(Tabs); case row(Row); case seatPicker(SeatPicker); case passengerCount(PassengerCount); case flightCard(FlightCard) }
```

- **A text or children** (OIU `string | Node[]`): a case may be a children list,
  `@OpenUIModel enum RichText { case text(String); case nodes([Node]) }` (or `case
  children(OpenUIChildren)`, `string | any[]`); draw the list with `ForEach`.
- **Which component a child is:** `child.component(Icon.self)` gives the typed struct when the
  child is an `Icon` (nil otherwise), to rewrite children by type as OIU's Popover does; iterate
  `OpenUIChildren` (each `OpenUIEntry` is `.child(_)` or `.scalar(_)`).
- A one-case enum is its case's type (no union): `enum Node { case entry(OpenUIEntry) }` is `any`.
- **A union of unions** is one union: a case holding another `@OpenUIModel` enum adds that union's
  cases in its place, in the prompt and the schema.
- **Why a case wraps a component:** the case is how a union names the component type (`case
  flightCard(FlightCard)`), so the prompt can list it and the value decodes to a `FlightCard` you
  draw. Android writes the same union as a sealed interface whose component case wraps the
  generated `FlightCardComponent`; the prompt is the same.
- **A case holding a component or a model gives you its struct**: `case .flightCard(let card)`
  reads `card.from`, as a typed prop does. A component drawn this way is still its own element: its
  trigger and forms are its own.
- A component type (`[FlightCard]`, a union case) takes those components only; each is built from
  its element's props and drawn by the parent. Components cannot be record values. A component
  cannot hold itself directly (`var next: FlightCard?` in `FlightCard`); use an array.

### Draw any value: `OpenUIRender(value)` (react's `renderNode`)

`OpenUIRender(value)` draws an `OpenUIValue` as react-lang's `renderNode(value)`: a component draws
as itself (its own node: identity kept while streaming, errors reported, as any child), a string,
number or boolean as body text (`3`, `true`), an array as each item in order, null and plain objects
as nothing. Each item is one subview of your layout. Android: `OpenUIRender(value, modifier)`.

```swift
/// A cell that shows whatever the model put in it.
@OpenUIComponent
struct Cell: View {                  // Cell(value: any)
    var value: OpenUIValue
    var body: some View { HStack { OpenUIRender(value) } }
}
// Cell([Tag("Paid"), "pending", 3, {label: "x"}, null]) draws the Tag, "pending" and "3".
```

Only components the model wrote in the component's props draw, also inside an object
(`OpenUIRender(value[key: "label"] ?? .null)`). Data shaped like one (a tool result
`{type: "element", ...}`, a value the app built) stays data and draws nothing.

react-ui's containers with a fixed list of child types (Card, Tabs, Form, FormControl, ...) keep
that list, so their spec stays exactly react-ui's: to put yours in a container, write your own
container with a typed child prop, like `Screen` above.

## Models

Types the model writes as data, not drawn views, take `@OpenUIModel` (`@OpenUIComponent` is for
views only; on other types it is a compile error whose fix-it writes `@OpenUIModel`).

On a struct it is a **named model**: listed in the prompt like a component, written by name, read by
its parent. It draws nothing itself; register it with the components:

```swift
/// One data series.
@OpenUIModel
struct Series {                       // Series(name: string, values: number[]) — One data series.
    var name: String
    var values: [Double]
}

/// Lines over categories.
@OpenUIComponent
struct LineChart: View {
    var labels: [String]
    var series: [Series]              // series: Series[]
    var body: some View {
        Chart(series, id: \.name) { s in
            ForEach(Array(zip(labels, s.values)), id: \.0) { label, value in
                LineMark(x: .value("Label", label), y: .value(s.name, value)).foregroundStyle(by: .value("Series", s.name))
            }
        }
    }
}

/// One tab.
@OpenUIModel
struct TabItem {                      // TabItem(label: string, content: (FlightCard | LineChart)[])
    var label: String
    var content: [TabContent]         // a model may hold components; the parent draws them
}

@OpenUIModel
enum TabContent { case flightCard(FlightCard); case lineChart(LineChart) }

/// Tabs over content.
@OpenUIComponent
struct Tabs: View {
    var items: [TabItem]
    @State private var open = 0
    var body: some View {
        Picker("", selection: $open) { ForEach(items.indices, id: \.self) { Text(items[$0].label).tag($0) } }
        if items.indices.contains(open) {
            ForEach(items[open].content.indices, id: \.self) { i in
                switch items[open].content[i] {
                case .flightCard(let card): card
                case .lineChart(let chart): chart
                }
            }
        }
    }
}
```

A model has no state of its own (no `@OpenUIBinding`; it may hold actions) and cannot be the root or
a tool's or action's data (those are inline objects). A model may also hold `OpenUIChildren`.

With `(.inline)` a struct is an **object type**, written inline (`{src: "a.png", alt: "A"}`), not
registered:

```swift
/// An image.
@OpenUIModel(.inline)
struct ImageRef {                     // {src: string, alt?: string}
    var src: String
    var alt: String?
}
```

- Models, inline objects and unions work in arrays, optionals and records, and inside each other.
- An inline object cannot hold `OpenUIChildren` (a compile error: use a component type, a union, or
  a named model).
- Types nested inside another type see their siblings (`enum Trip { @OpenUIModel(.inline) struct Price; @OpenUIModel enum Item { case price(Price) } }`).
- A struct from another package (one you cannot annotate) needs a small `@OpenUIModel(.inline)` mirror
  struct in your module. Existing `Codable` structs are fine: add `@OpenUIModel(.inline)` (OpenUI encodes
  and decodes them itself, Codable is not used).
- Tuples are not prop types (a compile error): they cannot be Equatable, so a view holding one
  re-renders on every streamed token.

## Functions

A library function (react-lang `defineFunction`) is a struct whose properties are its params and
whose `callAsFunction()` is the result; the model calls it by the type's name:

```swift
/// Join amount and currency.
@OpenUIFunction
struct FormatPrice {                  // @FormatPrice(amount: number, currency: string) → string
    var amount: Double
    var currency: String
    nonisolated func callAsFunction() -> String { "\(currency) \(amount)" }
}
```

`TextContent(@FormatPrice(6120, "INR"))`. Arguments of the wrong type, a throw or a name that
clashes with a built-in (`@Sum`, `@Count`, ...) are rejected: the call gives null, the clash is a
compile error. Params and results take the prop types: an optional param may come before a required
one, a keyword param is backticked (`` var `in`: Double `` is `in`), and a result may be a union, an
inline object or a record (`→ string | number`, `→ {x: number}`, `→ Record<string, number>`); an
optional result prints without `| null`, as lang-core. The program calls functions while it is evaluated, outside the main actor:
`nonisolated` on `callAsFunction()` is needed in a module with main-actor default isolation (new
Xcode 26 app targets) and harmless elsewhere.

## Tools

A tool the model calls with `Query("search_flights", {...})` or `Mutation(...)` is declared once,
as a struct whose properties are its arguments:

```swift
/// Search flights between two airports.
@OpenUITool(returns: [Flight].self)
struct SearchFlights {
    var from: String
    var to: String
    var date: String?                                   // optional: absent from `required`
}

/// A flight a search found.
@OpenUIModel(.inline)
struct Flight { var code: String; var price: Double }
```

- **Name:** the type's name in snake_case (`search_flights`; an acronym stays one word,
  `GetURLPreview` → `get_url_preview`); `@OpenUIName("find_flights") @OpenUITool` names it yourself.
  **Description:** the `///` comment. An argument's or result field's `///` comment is its
  `description` in the spec's schemas (the prompt does not print it).
- **Arguments and result** use the prop types (scalars, choices, arrays, records, inline
  `@OpenUIModel(.inline)` structs and unions of these); OpenUI encodes them, Codable is not used. Leave out `returns:` for a tool with no result;
  a struct without properties takes no arguments.
- Register it in the library (`tools: [SearchFlights.self]`, "The library"): the exported spec
  lists it in `tools` as a lang-core `ToolSpec` (`{name, description, inputSchema, outputSchema}`,
  inline JSON Schema, `{}` for no result) for the backend's prompt ("Spec export and backend").
- Answer it on the view, one typed handler per tool; the result type is checked by the compiler:

```swift
OpenUIView(text, isStreaming: isStreaming)
    .openUILibrary(AppLibrary.library)
    .openUITool(SearchFlights.self) { args in try await api.flights(from: args.from, to: args.to, date: args.date) }
    .openUITool(ClearCart.self) { _ in cart.clear() }   // a tool with no result
```

- A tool the library declares with no handler is reported through `.onOpenUIError` (a
  `tool-not-found` error, with the message's errors) unless `.openUITools(provider)` may answer it.
  With many tools, wrap the `.openUITool` calls in your own `ViewModifier`.
- Calls run on the main actor; a thrown error is reported as `tool-error` with its message,
  arguments that do not fit the type as `tool-error` naming it, and a name nothing answers as
  `tool-not-found` listing the registered names. A mutation runs to the end even when the message
  goes away (react-lang has no cancellation); the rest of its action plan then does not run.
- Results are cached per message by tool name and arguments; a new closure on a redraw never
  refetches. While a query loads, the message is dimmed under a spinner and a failed query shows
  its defaults.
- Prototypes can answer a tool by name without declaring it:
  `.openUITool("echo") { (args: OpenUIValue) in args }`, or with Codable types,
  `.openUITool("list_tickets") { (args: TicketQuery) in try await api.tickets(status: args.status) }`.
  A dynamic set (an MCP server's) is `.openUITools(provider)` ("Tool providers"). Name such tools
  in the prompt yourself.
- IDs in arguments and results are best strings: JSON numbers lose precision above 2^53.

### Tool providers

`.openUITools(provider)` (or the full initializer's `toolProvider:`) takes an
`OpenUIToolProvider`, for a dynamic set of tools such as an MCP server's:

```swift
struct MyTools: OpenUIToolProvider {
    let api: TicketAPI                                   // your app's client (a placeholder here)

    func call(_ name: String, arguments: OpenUIValue) async throws -> OpenUIValue {
        switch name {
        case "list_tickets":
            let rows = try await api.tickets(status: arguments[key: "status"]?.stringValue)
            return try OpenUIValue(encoding: rows)            // any Encodable
        default:
            throw OpenUIToolNotFound(name: name, available: ["list_tickets"])
        }
    }
}
```

- The provider may be built inline in `body`: the latest one is used at call time, and a new value
  never refetches anything.
- Results are cached per message by tool name and arguments. Setting `session.toolProvider` (a new
  data source, for example another account) drops the cache and refetches.
- A thrown error is reported as `tool-error` (its `localizedDescription` is the message);
  `OpenUIToolNotFound` as `tool-not-found`. A failed query shows its defaults.
- While a query loads, the message is dimmed under a spinner; `session.query.isLoading` and
  `session.query.errors` tell the same; `session.retryQueries()` refetches failed queries.
- `OpenUITools(["name": { args in ... }])` is the function-map form.
- JSON: `OpenUIValue(jsonObject:)`, `.jsonObject`, `OpenUIValue(json:)`, `.jsonString`,
  `OpenUIValue(encoding:)` and `value.decode(T.self)`.

## The library

A library lists your components, groups, functions, actions and tools, in prompt order, with an
explicit root (react-lang `createLibrary`). Build it once (a `static let`):

```swift
enum AppLibrary {
    static let library = OpenUILibrary(
        root: Screen.self,
        components: [Screen.self, FlightCard.self, Series.self, LineChart.self, TabItem.self, Tabs.self, Row.self,
                     SeatPicker.self, PassengerCount.self],
        componentGroups: [
            OpenUIGroup("Travel", [Screen.self, FlightCard.self, Row.self, Tabs.self, TabItem.self],
                        notes: ["- Show flights as FlightCard."]),
            OpenUIGroup("Charts", [LineChart.self, Series.self]),
            OpenUIGroup("Forms", [SeatPicker.self, PassengerCount.self], notes: ["- Wrap fields in a form."]),
        ],
        functions: [FormatPrice.self], actions: [CopyToClipboard.self], tools: [SearchFlights.self])
}
```

- `OpenUILibrary(root:components:componentGroups:functions:actions:tools:)` builds a library of
  your components only (`root:` is required); to add yours to another library (a component
  library's), extend it. `extend(components:componentGroups:functions:actions:tools:)` takes the same lists
  and keeps the library's root.
- **A mistake stops the app** with `preconditionFailure("OpenUILibrary: <reason>")`: a component
  name the library already has (`extend` never replaces a component; react-lang `add`), a group
  naming a component the library does not have, a function or action name that clashes with a
  built-in or another name, a tool name used twice, a tool, action or function taking (or
  returning) a component or an action (their values are data: a component or an action there
  would never decode). The definitions are code, so a mistake is a bug: the first launch shows it.
- **`try OpenUILibrary.validated(...)`** and **`try library.validatedExtend(...)`** take the same
  parameters and throw `OpenUILibraryError` with that reason instead: for tests, and for a library
  assembled at run time.
- `componentGroups:` lists components under prompt headings with notes for the model (react-lang
  `componentGroups`, `{name, components, notes}`). A group with a name the library already has
  (a component library's "Forms") adds its components and notes to that group; other groups
  follow. Notes are printed as written: start each with `- `.
- Nothing joins a list by itself: a component appears where a prop takes any component
  (`OpenUIChildren`, Stack's children) or names it.
- **Registration lists the types** (`FlightCard.self`): Swift has no generated module object, so
  each library names its types; a type registered twice, or a prop naming a type that is not
  registered, stops the app. (Android's build generates one object per module listing what it
  annotates, such as `AppOpenUI`: "The same on iOS/Android".)
- **What to register:** every `@OpenUIComponent` and every named `@OpenUIModel` the prompt may
  use, in `components:` (a model is listed like a component and can be in a group). Inline objects
  (`@OpenUIModel(.inline)`) and unions are not registered. The root must be a component (a model
  draws nothing: `OpenUILibrary: The root "Series" is an @OpenUIModel...`). A prop naming a
  component or model the library does not register stops the app ("Component ... is not in the
  library").

### For component libraries

The builder API is how component libraries are written; it is not app API,
and apps cannot reach it without `@_spi(OpenUIBuilder) import OpenUI`. What the macros expand to
(`_typedComponent`, `_typedModel`, `OpenUIProp._typed`, `context._read`, `_openUIBinding`,
`_OpenUIComponentBody`) is public only because expanded code lives in your module; it is
underscored and left out of the documentation. Right-click an attribute in Xcode and choose
"Expand Macro" to see it.
What a component library uses beyond the component API above. A library links the
`OpenUIRuntime` product (the `OpenUI` module without the macro plugin, so it also builds where one
SDK is forced on every target, as `xcodebuild -sdk iphonesimulator` does), and imports the builder
with `@_spi(OpenUIBuilder) import OpenUI` (`OpenUIComponentDefinition(name:props:role:view:)`,
`.part`, `OpenUIComponentRole`, `OpenUILibrary(components:root:...)`, `extend(definitions:)`).

| API | What |
| --- | --- |
| `OpenUIFlexBox(entries:row:gap:align:justify:wrap:)` | The flex container of Stack and Card |
| `OpenUIFlowLayout`, `OpenUIColumnLayout` | Its row (wrapping, justify) and column layouts |
| `OpenUIFlexGrow`, `OpenUIZeroMinWidth`, `OpenUIKeepsWidth` | Layout values a child sets (`flex: 1`, `min-width: 0`, keeps width) |
| `.openUIWordMinWidth(_:size:)`, `.openUINaturalMinWidth()` | Min-content widths in a shrinking row |
| `OpenUIMarkdownText(_:size:heavy:lineBreaks:)` | The markdown view of TextContent and Callout |
| `OpenUIMetrics` | Dynamic Type scaled fonts (`body`, `heading`) and input widths |
| `OpenUITheme.Colors.accentIsTint` (read-only) | The accent follows `.tint` |
| `OpenUIEntry.keyed(_:)` | Stable `ForEach` keys for a list of entries |
| `\.openUIStretchesToWidth`, `\.openUIFieldLabel`, `\.openUIRenderObserver` | Environment a container sets or a view reads |
| `context.nodeID`, `child.nodeID`, `OpenUINodeID.none`, `context.limits`, `context.strayViews()` | Identity, limits, parts' stray children |
| `\.openUIField`, `\.openUIFieldError` | The field (and its error) of a component with the role `.formField` drawn with `typedView` |
| `.openUILayoutProbe(_:_:_:)`, `.openUILayoutClip(_:_:)` | Layout instrumentation for the observer |

### Public types

| Type | What it is |
| --- | --- |
| `OpenUIView` | One message: `(text, isStreaming:)` or `(text, isStreaming:, state:)` with the setup modifiers, `(source:isStreaming:library:...)`, or `(session:)` |
| `.openUILibrary`, `.openUITool` (typed: `(SearchFlights.self)`, or by name), `.openUITools`, `.onOpenUIAction` (general, or typed: `(ShareTrip.self)`), `.onOpenUIError` | Setup modifiers |
| `@OpenUIComponent` (a component, on a View), `@OpenUIModel` (a named model on a struct, `(.inline)` an object type, a union on an enum), `@OpenUIName("name")`, `@OpenUIBinding`, `@OpenUIAction`, `@OpenUIFunction`, `@OpenUITool` | The typed API |
| `OpenUIBinding`, `OpenUIFormField`, `OpenUIField`, `OpenUIForm`, `OpenUIFormScope` | Two-way props, form fields and forms |
| `OpenUIActionPlan` | Action props |
| `OpenUIActionType`, `OpenUIActionDefinition`, `OpenUIFunctionType`, `OpenUIFunctionDefinition`, `OpenUIToolType`, `OpenUIToolDefinition`, `OpenUINoResult` | What the action, function and tool declarations expand to |
| `OpenUIComponentType`, `OpenUIPropValue`, `OpenUIValueScope`, `OpenUIBindable`, `OpenUIChoice`, `OpenUIRules` | Typed component protocols and values |
| `\.openUITrigger` (`OpenUITrigger`), `\.openUIIsStreaming` | What a typed component reads from the environment |
| `OpenUISession` | One message's runtime, for feeding text yourself |
| `OpenUILibrary` | Components, groups, functions, actions, tools, root and spec (`OpenUILibrary(root:components:componentGroups:functions:actions:tools:)` and its throwing `OpenUILibrary.validated(...)`, `extend(components:componentGroups:functions:actions:tools:)` and its throwing `validatedExtend(...)`, `specJSON`), `OpenUI.exportSpec(_:to:)` |
| `OpenUIGroup` | react-lang `componentGroups`: prompt headings and notes |
| `OpenUIComponentGroup` | The same for builder libraries (component names) |
| `OpenUIComponentDefinition` (`_typedComponent`, `_typedModel`), `OpenUIProp`, `OpenUIPropType`, `OpenUIPropLimit` | What the component macros expand to |
| `OpenUIComponentContext`, `OpenUIChild`, `OpenUIChildren`, `OpenUIEntry`, `OpenUIRender`, `OpenUIPress`, `OpenUIFieldContext` | Children, any value drawn, and the context the expansions read |
| `OpenUIEmpty` | A component view that draws no box (React's `null`) |
| `OpenUIToolProvider`, `OpenUITools`, `OpenUIToolNotFound`, `OpenUIToolArgumentsError` | Tools |
| `OpenUIActionEvent`, `OpenUIActionContext` | Actions |
| `OpenUIState` | Saved and restored state |
| `OpenUIValue` | Alias of the parser's `PropValue` (values; JSON through `OpenUIValue(jsonObject:)`, `.jsonObject`, `OpenUIValue(encoding:)`, `.decode(T.self)`) |
| `OpenUIError` | Alias of the parser's `OpenUIError` |
| `OpenUIElement`, `OpenUIActionPlanValue`, `OpenUIFunctionImplementation` | Aliases of the parser's `ElementNode`, `ActionPlan` (the steps a press runs), `LibraryFunction` |
| `OpenUIQueryState`, `OpenUILimits`, `OpenUILibraryError`, `OpenUIComponentInfo` | Supporting values |
| `OpenUITheme` (`Colors`, `Typography`, `Spacing`, `Radii`), `.openUITheme(_:)`, `\.openUIColors` | Theme |
| `OpenUIRenderObserver`, `OpenUINodeInfo` (`slots`, `objectSlots`), `OpenUINodeID`, `OpenUIRenderedNode`, `OpenUILayoutReport`, `.openUIRenderObserver(_:)` | Optional instrumentation |

## Rendering

Links (`@OpenUrl` and markdown links) never reach `.onOpenUIAction`: `OpenUIView(text, isStreaming:)`
opens them with SwiftUI's `openURL`, http and https only. To handle them yourself, set your own
`openURL` on the view:

```swift
.environment(\.openURL, OpenURLAction { url in
    router.open(url); return .handled
})
```

Every event has `humanFriendlyMessage`, `formName` and `formState`; read a submitted form's field
with `event.context.fieldValue("email")`, and as text with
`event.context.fieldValue("email")?.displayString` (`stringValue` instead gives nil for a value that
is not a string, such as a slider's number).

### Feeding text yourself, and the full initializer

The full initializer takes every input as an argument and ignores the setup modifiers (links
reach `onAction` as `.openURL`; the accent is the theme's):

```swift
OpenUIView(source: message.text, isStreaming: message.isStreaming, library: library,
           toolProvider: tools, onAction: handle, onError: { errors = $0 })
```

- Pass the whole text so far each time; text that extends the previous text is parsed
  incrementally, anything else is treated as a regenerated message.
- While `isStreaming` is true, buttons and inputs are disabled, queries wait and no errors are
  reported (one empty `onError([])` clears earlier ones).
- To feed text yourself, keep an `OpenUISession` (for example in your message model, so a lazy list
  that recreates rows keeps it) and show it with `OpenUIView(session:)`:

```swift
let session = OpenUISession(library: library, toolProvider: tools, onAction: handle)
session.append(chunk)      // as chunks arrive (several chunks in one turn are parsed once)
session.finish()           // the stream ended
session.replace(newText)   // the message was regenerated
session.deactivate()       // the message left for good (stops pending plans and fetches)
```

### State persistence

`OpenUIView(text, isStreaming:, state:)` writes the binding once per user change (an edit, `@Set`,
`@Reset`), never for declared defaults or a restored state, and restores a state the app sets. The
full initializer has the same as `initialState` and `onStateUpdate`. Save the `OpenUIState`
(`state.json`) to keep a message's state across launches (`OpenUIState(json:)` restores it). `$`
keys are the message's variables; other keys are form fields
(`{"contact": {"email": {"value": "a@b.c"}}}`).

### Theme

The accent is SwiftUI's tint: `.tint(Color("Brand"))` (an asset colour with a dark variant themes
light and dark). Without `.tint`, the app's accent colour is used. In your components draw the
accent with `colors.accentStyle` (`@Environment(\.openUIColors) private var colors`): it is the tint,
or the theme's accent when the app sets a theme. Use system colours or `colors` for the rest. For
full control (every colour, type sizes, spacing, radii) set a theme; its accent then wins over the
tint:

```swift
var theme = OpenUITheme.default
theme.light.surface = Color(white: 0.98)
theme.typography.body = 17
// on each OpenUIView, or on the chat view around them:
ChatView(model: model).openUITheme(theme)            // views read @Environment(\.openUIColors)
```

### Testing and instrumentation

Every button has its label as accessibility label, inputs show their placeholder, and form fields
carry their FormControl label, so UI tests find them by text. `.openUIRenderObserver(_:)` attaches an
`OpenUIRenderObserver` that is told each component render (with its presses and field), mount and
unmount; it is nil by default and costs nothing then. An observer whose `observesLayout` is true is
also told where views were laid out (`didLayout(OpenUILayoutReport)`): each component's box, a
table's header cells, scroll box and scroll buttons, a chart's categories, legend entries and scroll
body, with the clipping containers around each, in the coordinate space named
`OpenUILayoutReport.coordinateSpace`.

### OpenUILang (the parser)

The `OpenUILang` product is the native Swift parser and headless runtime for OpenUI Lang: a
file-for-file port of `@openuidev/lang-core` 1.2 (parser, streaming, evaluation, store, actions,
queries, form rules). Foundation only, no dependencies, Swift 6 ready (`Sendable` public types).
The `OpenUI` runtime depends on it; use it on its own for a headless client or another UI toolkit:

```swift
.product(name: "OpenUILang", package: "swift-lang"),
```

The API guide and quick start are the module README in `Sources/OpenUILang/Readme.swift`; the
deviations from lang-core, with reasons, are in `Sources/OpenUILang/Provenance.swift`. In the quick
start there, `Input("name", "", $name)` passes `$name` as Input's third parameter (`type`); a binding
to the value is `Input("name", "Your name", "text", {}, $name)`, as in
`Tests/OpenUILangTests/QuickStartTests.swift`.

## Spec export and backend

### Connect your backend

The app sends the conversation to your backend; the backend prompts the model and streams the reply
text back; the app draws it.

1. **Prompt.** Export the library's spec ("Export the spec", below) and build the system prompt from it on
   the backend with lang-core's generator. The spec's `tools` (your `@OpenUITool` tools, "Tools")
   go in `promptOptions.tools`:

   ```js
   import { generateSystemPrompt } from "@openuidev/lang-core";
   const prompt = generateSystemPrompt({
     library: spec,                       // the exported openui-spec.json
     promptOptions: {
       preamble: "You are ...",
       additionalRules: ["Reply with OpenUI Lang only."],
       tools: spec.tools,                 // [{name, description, inputSchema, outputSchema}, ...]
     },
   });
   ```

   `promptOptions.tools` replaces `spec.tools`: when you add tools of your own (an MCP server's),
   merge them, `tools: [...spec.tools, ...mcpTools]`. A tool is a name (`"list_tickets"`) or an
   object with `name`, `description`, `inputSchema` and `outputSchema` (JSON Schema): the prompt
   then shows the model its arguments and result, so it writes the right `Query` arguments and
   reads the right fields. The spec is built when you export it, never sent by the app.

   It writes the syntax rules, actions and the component signatures. Rebuild it whenever the spec
   changes.
2. **Stream.** Reply with Server-Sent Events, one JSON object per `data:` line:
   `data: {"delta": "root = Stack(["}` for each piece of text, `data: {"done": true}` at the end,
   `data: {"error": "message"}` on failure. Send pure OpenUI Lang (tell the model: no prose, no code
   fences). If the backend runs its own tools, hold back the text of a model round until you know
   it ends without a tool call: the model often writes a sentence before the call, and that
   sentence followed by the next round's program is not OpenUI Lang.
3. **Client.** The quick start's `ChatModel.stream(into:)`: `URLSession.bytes`, a status check, one
   frame per `data:` line, the text appended to the reply.
4. **Actions.** `.onOpenUIAction` gets `.continueConversation` when the user presses a button that
   continues the chat: send its message (and the submitted form, "Forms") as the next user turn
   and stream the new reply into a new message.

### Export the spec

The spec (`library.specJSON`) is the JSON the backend's prompt is built from: your components,
their props in order and their descriptions, plus your tools (`tools`, lang-core `ToolSpec`s).
Export it as a build step and commit it beside the backend's prompt.

Xcode app targets: write it from a unit test, and run that test in CI or a build step. Build the
path from the test file's own location (a relative path resolves against the test process's
working directory, not your repository); with the test at `MyAppTests/SpecTests.swift`, this writes
`openui-spec.json` at the repository root:

```swift
import OpenUI
import XCTest
@testable import MyApp

final class SpecTests: XCTestCase {
    @MainActor func testExportSpec() throws {
        let spec = URL(fileURLWithPath: #filePath)          // <repo>/MyAppTests/SpecTests.swift
            .deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("openui-spec.json")     // <repo>/openui-spec.json
        try OpenUI.exportSpec(AppLibrary.library, to: spec)
    }
}
```

`@MainActor` is needed in a new Xcode 26 app target, whose code is main-actor isolated by default.

An iOS app's tests run on a simulator (name one you have installed):

```sh
xcodebuild test -scheme MyApp -only-testing:MyAppTests/SpecTests/testExportSpec \
    -destination 'platform=iOS Simulator,name=iPhone 16' && git diff --exit-code openui-spec.json
```

SwiftPM packages can also use the command plugin of this package:

```sh
swift package --disable-sandbox openui-export-spec \
    --target TravelComponents --library travelLibrary --output openui-spec.json
```

- `--target`: the module that defines the library (a target of one of your library products).
- `--library`: the name of your library: a global `let` (`travelLibrary`), a static member
  (`AppLibrary.library`, `Module.AppLibrary.library`), or any Swift expression of type
  `OpenUILibrary`; add `--import <Module>` for other modules it names.
- `--disable-sandbox`: the plugin builds and runs a three-line program that imports your module
  (the spec exists only at run time), which a sandboxed plugin cannot do.
- That program runs on your Mac, so the package must declare macOS beside iOS:
  `platforms: [.iOS(.v17), .macOS(.v14)]`. With iOS alone the export fails and says so.
- Add `&& git diff --exit-code openui-spec.json` in CI to fail when the committed spec is stale.

### Verification

- `Sources/OpenUILang` is checked against lang-core 1.2: its conformance cases, a differential
  against lang-core and a regular-expression fuzz against JavaScript `RegExp`.
- The shared fixture (`Tests/SharedFixtureTests`): the library of `Fixtures/reference.mjs`
  (react-lang + zod) written with the typed API exports the same components, groups, root and
  tools, and lang-core's prompt for it equals the reference's byte for byte. The Android SDK runs
  the same test on the same files.

## Errors

`.onOpenUIError { errors in ... }` (on the message whose errors you want) receives every problem
as `OpenUIError` (`code`, `message`, `hint`, `component`, `path`, `toolName`), and an empty list
when everything is resolved. Show `"\(error.message) \(error.hint ?? "")"`, or send the list to the
model to correct its reply. Codes include `unknown-component`, `missing-required`, `type-mismatch`,
`runtime-error`, `tool-not-found`, `tool-error`, `unknown-action-step`, `depth-limit` and `size-limit`.

### Limits

Model output is untrusted. `OpenUILimits` (passed to `OpenUIView` or `OpenUISession`) caps it; what
does not fit is cut and reported as `size-limit`:

| Limit | Default |
| --- | --- |
| nesting (fixed, the parser's budget) | 128 levels (`depth-limit`) |
| `messageBytes` | 1 MiB of text |
| `nodes` | 10,000 components, values and arrays per message (also bounds chart cells) |
| `tableRows` | 5,000 rows per column |
| `chartPoints` | 2,000 labels or values per chart |
| `chartHeight` | 2,000 pt |
| `markdownCharacters` | 16,384 UTF-16 code units per text |
| Query refresh interval (fixed) | at least 1 s |

A custom prop can declare its own cap: `.array("points", of: .number, limit: .items(500))`.
Links in markdown and `@OpenUrl` never open anything themselves; values from tools are data and
never become components or bindings.

## v1 gaps

- **Your own field cannot go in react-ui's Form or FormControl**: their signatures list the
  built-in inputs only, so a library with them keeps react-ui's prompt. Use the field on its own,
  or in your own form (`OpenUIForm`, "Forms").
- `extend` never replaces a component (react-lang `add`); replacing one comes with `override`
  later.

### Differences from react-lang 1.2

- `onStateUpdate` fires once per form-field edit (react-lang fires twice).
- A default stored with `OpenUIFieldContext.setDefault` fires no `onStateUpdate` (react-lang's store
  subscription reports it once) and is stored as `{"value": ...}` without react-ui's
  `componentType`.
- Plans stop when the message is replaced, not only when it is unmounted.
- Setting `session.toolProvider` drops cached results (react-lang keeps them). A new provider value
  on a redraw changes nothing, as react-lang's stable provider.
- Tool, form, field and state names are own keys: `constructor` or `__proto__` are ordinary names;
  tool results are data, never elements or bindings.
- No `render-error`: views cannot throw and every accessor is total.
- `@OpenUrl` with a string that is not a URL reports a `runtime-error` and sends no event; a URL
  that is not http or https is delivered with `allowedURL == nil`.
- Fields that are not on screen (a Table page that is not shown, a closed tab) are not registered,
  so they are not validated (as react-ui).
- No `prompt()`: the backend builds the system prompt from the exported spec with lang-core's
  `generateSystemPrompt`.
- Resource limits (above) are native; react-lang has none.
- `McpToolError` has no counterpart (`mcp-error` is never reported); Cloud response bundles with
  scripts are not supported.
- Markdown: paragraphs, headings, lists, bold, italic, inline code and http(s) links; bare URLs are
  not auto-linked; tables and images in markdown are drawn as text.

## The same on iOS/Android

The Android SDK reads the same declarations from Kotlin and exports the same spec, so one component
gives one prompt on both (the shared fixture checks it). What differs there:

- A component is a `@Composable` function, and a function cannot be a type, so the build generates
  one handle per component named `<Name>Component` (`FlightCardComponent`), used for props, union
  cases and registration. It stays red in the IDE until the first build (as Room or Hilt types).
  Swift uses the type itself (`FlightCard.self`).
- Kotlin defaults must be constants (literals, enum entries, `emptyList()`): another default is a
  build error that says to write `= null` and apply the default in the body. Swift takes any
  initial value.
- An enum value is the entry name as written; Kotlin cannot spell values such as `"16:9"` or
  `"N/A"` in v1 (Swift's raw values can).
- Tool arguments and results are plain data classes (`@Serializable` ones work); Swift's are
  `@OpenUIModel` structs.
- Registration: the Android build generates one object per module listing everything annotated in
  it (`AppOpenUI`), so `OpenUILibrary(AppOpenUI, root = ScreenComponent)` registers a module at
  once; Swift lists the types (`components: [Screen.self, ...]`).
- `@OpenUIName` goes on the same places on both (Kotlin also names an enum entry's wire value
  with it; Swift uses the raw value, and a named Swift choice enum also takes `@OpenUIModel`).

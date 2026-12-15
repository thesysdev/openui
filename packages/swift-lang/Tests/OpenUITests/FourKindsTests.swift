// The four kinds through the real renderer (README "The four kinds"): components, named models a
// parent reads (Tabs + TabItem with children, LineChart + Series), inline objects, unions mixing a
// component, a string and an inline object; `@OpenUIName` names; and `OpenUIForm`. Each prompt line
// is the line react-lang 1.2 prints for the equivalent zod (generated with defineComponent +
// createLibrary; the zod is next to each type) and the line the Kotlin side prints.
#if os(macOS)
import AppKit
@_spi(OpenUIApp) @testable import OpenUI
@testable import OpenUIApp
import SwiftUI
import XCTest

/// What the test components saw.
@MainActor enum FK {
    static var lines: [String] = []
    static var forms: [String: OpenUIFormScope] = [:]
    static var values: [String: Binding<String?>] = [:]
    static var actions: [String: OpenUIActionPlan] = [:]
    static func reset() { lines = []; forms = [:]; values = [:]; actions = [:] }
}

/// A button.
@OpenUIComponent
struct TapButton: View {
    var label: String
    var action: OpenUIActionPlan?
    var body: some View {
        let _ = FK.actions[label] = action
        Button(label) { action?() }
    }
}

/// The root.
@OpenUIComponent
struct Screen: View {
    var children: OpenUIChildren                       // z.array(z.any())
    var body: some View { VStack { children } }
}

/// One tab.
@OpenUIModel
struct TabItem {                                       // TabItem: z.object({label: z.string(), content: z.array(z.any())})
    var label: String
    var content: OpenUIChildren
}

/// Tabs over content.
@OpenUIComponent
struct Tabs: View {
    var items: [TabItem]                               // z.array(TabItem.ref)
    var body: some View {
        let _ = FK.lines.append("Tabs " + items.map(\.label).joined(separator: ","))
        VStack {
            if let first = items.first { first.content }
        }
    }
}

/// One data series.
@OpenUIModel
struct Series {                                        // Series: z.object({name: z.string(), values: z.array(z.number())})
    var name: String
    var values: [Double]
}

/// Lines over categories.
@OpenUIComponent
struct LineChart: View {
    var labels: [String]                               // z.array(z.string())
    var series: [Series]                               // z.array(Series.ref)
    var body: some View {
        let _ = FK.lines.append("LineChart " + labels.joined(separator: ",") + " "
                                + series.map { "\($0.name)=\($0.values.map { String(Int($0)) }.joined(separator: "/"))" }.joined(separator: " "))
        Text("chart")
    }
}

/// A flight.
@OpenUIComponent
struct FlightCard: View {
    var from: String
    var to: String
    var body: some View {
        let _ = FK.lines.append("FlightCard \(from)-\(to)")
        Text("\(from) → \(to)")
    }
}

/// An image (an inline object).
@OpenUIModel(.inline)
struct ImageRef {                                      // z.object({src: z.string(), alt: z.string().optional()})
    var src: String
    var alt: String?
}

/// A picture.
@OpenUIComponent
struct Avatar: View {
    var image: ImageRef
    var body: some View {
        let _ = FK.lines.append("Avatar \(image.src) \(image.alt ?? "nil")")
        Text(image.src)
    }
}

/// A string, an image or a flight (a union).
@OpenUIModel
enum Leading {                                         // z.union([z.string(), ImageRef, FlightCard.ref])
    case text(String)
    case image(ImageRef)
    case card(FlightCard)
}

/// A row with a leading item.
@OpenUIComponent
struct Row: View {
    var leading: Leading
    var title: String
    var body: some View {
        let lead: String = switch leading {
        case .text(let t): "text(\(t))"
        case .image(let i): "image(\(i.src))"
        case .card(let c): "card(\(c.from)-\(c.to))"           // the case holds the component's struct
        }
        let _ = FK.lines.append("Row \(lead) \(title)")
        Text(title)
    }
}

/// A note.
@OpenUIComponent
struct Note: View {
    var title: String
    @OpenUIName("body") var bodyText: String?          // z.object({title: z.string(), body: z.string().optional()})
    var body: some View {
        let _ = FK.lines.append("Note \(title) \(bodyText ?? "nil")")
        Text(title)
    }
}

/// A text field.
@OpenUIComponent
struct TextBox: View {
    var name: String
    var rules: OpenUIRules?
    @OpenUIBinding var value: String?
    var body: some View {
        OpenUIFormField(name, value: $value, rules: rules) { field in
            let _ = FK.values[name] = field.$value
            let _ = FK.lines.append("TextBox \(name) \(field.value ?? "nil") \(field.error ?? "-")")
            Text(field.value ?? "")
        }
    }
}

/// A form with its own submit button.
@OpenUIComponent
struct SignupForm: View {
    var name: String
    var fields: OpenUIChildren                         // z.object({name: z.string(), fields: z.array(z.any()), submitLabel: z.string().optional()})
    var submitLabel: String?
    var body: some View {
        OpenUIForm(name) { form in
            let _ = FK.forms[name] = form
            fields
            Button(submitLabel ?? "Submit") { form.submit(submitLabel ?? "Submit", nil) }
        }
    }
}

/// A form whose own field is inside its `OpenUIForm`.
@OpenUIComponent
struct EmailForm: View {
    var name: String
    var rules: OpenUIRules?
    @OpenUIBinding var email: String?
    var body: some View {
        OpenUIForm(name) { form in
            let _ = FK.forms[name] = form
            OpenUIFormField("email", value: $email, rules: rules) { field in
                let _ = FK.values["email"] = field.$value
                let _ = FK.lines.append("EmailForm \(field.value ?? "nil") \(field.error ?? "-")")
                Text(field.value ?? "")
            }
        }
    }
}

@MainActor
final class FourKindsTests: XCTestCase {
    static let library = OpenUILibrary(root: Screen.self, components: [
        Screen.self, Tabs.self, TabItem.self, LineChart.self, Series.self, FlightCard.self, Avatar.self, Row.self, SignupForm.self,
        Note.self, TextBox.self, EmailForm.self, TapButton.self,
    ])

    override func setUp() { MainActor.assumeIsolated { FK.reset() } }

    /// lang-core prompt.ts: `signature — description`.
    func promptLine(_ name: String) throws -> String? {
        let spec = try OpenUIValue(json: Self.library.specJSON)
        guard let c = spec[key: "components"]?[key: name], let signature = c[key: "signature"]?.stringValue else { return nil }
        let description = c[key: "description"]?.stringValue ?? ""
        return description.isEmpty ? signature : "\(signature) — \(description)"
    }

    /// The lines react-lang 1.2 prints for the zod written next to each type.
    func testPromptLinesMatchReactLang() throws {
        XCTAssertEqual(try promptLine("Screen"), "Screen(children: any[]) — The root.")
        XCTAssertEqual(try promptLine("Tabs"), "Tabs(items: TabItem[]) — Tabs over content.")
        XCTAssertEqual(try promptLine("TabItem"), "TabItem(label: string, content: any[]) — One tab.")
        XCTAssertEqual(try promptLine("LineChart"), "LineChart(labels: string[], series: Series[]) — Lines over categories.")
        XCTAssertEqual(try promptLine("Series"), "Series(name: string, values: number[]) — One data series.")
        XCTAssertEqual(try promptLine("FlightCard"), "FlightCard(from: string, to: string) — A flight.")
        XCTAssertEqual(try promptLine("Avatar"), "Avatar(image: {src: string, alt?: string}) — A picture.")
        XCTAssertEqual(try promptLine("Row"),
                       "Row(leading: string | {src: string, alt?: string} | FlightCard, title: string) — A row with a leading item.")
        XCTAssertEqual(try promptLine("SignupForm"),
                       "SignupForm(name: string, fields: any[], submitLabel?: string) — A form with its own submit button.")
        XCTAssertEqual(try promptLine("Note"), "Note(title: string, body?: string) — A note.")
        // An inline object is not listed; models are, in registration order.
        XCTAssertNil(try promptLine("ImageRef"))
        XCTAssertEqual(Self.library.componentNames.filter { ["TabItem", "Series"].contains($0) }, ["TabItem", "Series"])
    }

    func host<V: View>(_ view: V) -> NSWindow {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 800), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: view.frame(width: 358))
        window.orderFront(nil)
        return window
    }
    func settle(_ s: Double = 0.2) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }

    @discardableResult
    func render(_ source: String, onAction: @escaping @MainActor (OpenUIActionEvent) -> Void = { _ in },
                onError: @escaping @MainActor ([OpenUIError]) -> Void = { _ in },
                until drawn: () -> Bool) -> (OpenUISession, NSWindow) {
        let session = OpenUISession(library: Self.library, onAction: onAction, onError: onError)
        session.update(source: source, isStreaming: false)
        let window = host(OpenUIView(session: session))
        settle(until: drawn)
        return (session, window)
    }

    /// The parent reads its models' fields; a model's children draw where the parent puts them.
    func testParentReadsModels() {
        var errors: [OpenUIError] = []
        let (_, w) = render("""
            root = Screen([t, c])
            t = Tabs([TabItem("One", [FlightCard("DEL", "BOM")]), TabItem("Two", [])])
            c = LineChart(["Jan", "Feb"], [Series("Sales", [1, 2]), Series("Costs", [3, 4])])
            """, onError: { errors = $0 }, until: { FK.lines.contains("FlightCard DEL-BOM") && FK.lines.contains { $0.hasPrefix("LineChart") } })
        XCTAssertTrue(FK.lines.contains("Tabs One,Two"), "\(FK.lines)")
        XCTAssertTrue(FK.lines.contains("FlightCard DEL-BOM"), "the first tab's content draws: \(FK.lines)")
        XCTAssertTrue(FK.lines.contains("LineChart Jan,Feb Sales=1/2 Costs=3/4"), "\(FK.lines)")
        XCTAssertEqual(errors, [])
        _ = w
    }

    /// An inline object, and a union whose cases are a string, an inline object and a component.
    func testInlineObjectsAndUnions() {
        let (_, w) = render("""
            root = Screen([a, r1, r2, r3])
            a = Avatar({src: "me.png"})
            r1 = Row("hi", "text")
            r2 = Row({src: "x.png", alt: "x"}, "image")
            r3 = Row(FlightCard("GOI", "BLR"), "card")
            """, until: { FK.lines.filter { $0.hasPrefix("Row") }.count >= 3 && FK.lines.contains { $0.hasPrefix("Avatar") } })
        XCTAssertTrue(FK.lines.contains("Avatar me.png nil"), "\(FK.lines)")
        XCTAssertTrue(FK.lines.contains("Row text(hi) text"), "\(FK.lines)")
        XCTAssertTrue(FK.lines.contains("Row image(x.png) image"), "\(FK.lines)")
        XCTAssertTrue(FK.lines.contains("Row card(GOI-BLR) card"), "\(FK.lines)")
        _ = w
    }

    /// The model writes `body` by position; the value lands in `bodyText`.
    func testPromptNameDecodes() {
        let (_, w) = render("root = Screen([n])\nn = Note(\"Hello\", \"World\")", until: { FK.lines.contains { $0.hasPrefix("Note") } })
        XCTAssertTrue(FK.lines.contains("Note Hello World"), "\(FK.lines)")
        _ = w
    }

    /// react-lang createLibrary: the root is any component of the library, one that draws nothing
    /// too (a model); a root missing from `components` is the one root error. A tool cannot return
    /// a named model (it is a component).
    func testModelRootAndToolData() throws {
        let library = try OpenUILibrary.validated(root: Series.self, components: [Series.self])
        XCTAssertEqual(library.storage.root, "Series")
        XCTAssertThrowsError(try OpenUILibrary.validated(root: Series.self, components: [Screen.self])) { error in
            XCTAssertEqual("\(error)", "Root component \"Series\" was not found in components. Available components: Screen")
        }
        XCTAssertThrowsError(try OpenUILibrary.validated(root: Screen.self, components: [Screen.self, Series.self], tools: [LoadSeries.self])) { error in
            XCTAssertEqual("\(error)", "Tool \"load_series\": its result is Series; a tool returns data only "
                           + "(no components, models or actions; data structs are @OpenUIModel(.inline))")
        }
    }

    /// An unknown step in a plan is skipped silently; the steps after it still run (react-lang
    /// triggerAction ignores step types it does not know and reports nothing).
    func testUnknownActionStepIsSkipped() {
        var events: [String] = []
        var errors: [OpenUIError] = []
        let (_, w) = render("""
            root = Screen([b])
            b = TapButton("Go", Action([@ToAssistant("first"), FlightCard("A", "B"), @ToAssistant("second")]))
            """, onAction: { events.append($0.humanFriendlyMessage) }, onError: { errors = $0 }, until: { FK.actions["Go"] != nil })
        FK.actions["Go"]?()
        settle(until: { events == ["first", "second"] })
        XCTAssertEqual(events, ["first", "second"])
        XCTAssertEqual(errors.map(\.code), [])
        _ = w
    }

    /// `@OpenUrl` reaches onAction only for http and https; any other link is skipped silently and
    /// the plan goes on (as Kotlin's renderer).
    func testOpenUrlOnlyWebLinks() {
        var events: [String] = []
        let links = ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "  https://a.example",
                     "%68ttps://b.example", "mailto:x@y.z", "/relative", "HTTPS://c.example/x", "https://example.com/a b",
                     "http://d.example"]
        let steps = links.map { "@OpenUrl(\"\($0)\")" }.joined(separator: ", ")
        let (_, w) = render("root = Screen([b])\nb = TapButton(\"Go\", Action([\(steps), @ToAssistant(\"after\")]))",
                            onAction: { event in
            if case .openURL(let url, _) = event { events.append(url.absoluteString) } else { events.append(event.humanFriendlyMessage) }
        }, until: { FK.actions["Go"] != nil })
        FK.actions["Go"]?()
        settle(until: { events.last == "after" })
        XCTAssertEqual(events, ["HTTPS://c.example/x", "https://example.com/a%20b", "http://d.example", "after"])
        _ = w
    }

    /// OpenUIForm: the fields among the component's children store their values in the form's
    /// entry and are validated by `submit`, which then sends its label with the form.
    func testFormAroundChildren() {
        var events: [String] = []
        var states: [OpenUIState] = []
        let (session, w) = render("""
            root = Screen([f])
            f = SignupForm("signup", [TextBox("email", {required: true}), TextBox("note")], "Join")
            """, onAction: { events.append("\($0.humanFriendlyMessage)|\($0.formName ?? "-")"); if let s = $0.formState { states.append(s) } },
            until: { FK.forms["signup"] != nil && FK.values["email"] != nil })
        settle(until: { session.registeredFields(FK.forms["signup"]) == ["email"] })
        FK.forms["signup"]?.submit("Join", nil)
        settle(until: { FK.lines.last { $0.hasPrefix("TextBox email") } == "TextBox email nil This field is required" })
        XCTAssertEqual(events, [], "the required field fails")
        XCTAssertEqual(FK.lines.last { $0.hasPrefix("TextBox email") }, "TextBox email nil This field is required")
        FK.values["email"]?.wrappedValue = "a@b.co"
        settle(until: { session.state["signup"]?[key: "email"]?[key: "value"] == .string("a@b.co") })
        XCTAssertEqual(session.state["signup"]?[key: "email"]?[key: "value"], .string("a@b.co"))
        FK.forms["signup"]?.submit("Join", nil)
        settle(until: { events == ["Join|signup"] })
        XCTAssertEqual(events, ["Join|signup"])
        XCTAssertEqual(states.first?["signup"]?[key: "email"]?[key: "value"], .string("a@b.co"))
        _ = w
    }

    /// The component's own field inside its OpenUIForm belongs to that form.
    func testFormAroundOwnField() {
        var events: [String] = []
        let (session, w) = render("root = Screen([f])\nf = EmailForm(\"contact\", {required: true})",
                                  onAction: { events.append("\($0.humanFriendlyMessage)|\($0.formName ?? "-")") },
                                  until: { FK.forms["contact"] != nil && FK.values["email"] != nil })
        settle(until: { session.registeredFields(FK.forms["contact"]) == ["email"] })
        FK.forms["contact"]?.submit("Send", nil)
        settle(until: { FK.lines.last { $0.hasPrefix("EmailForm") } == "EmailForm nil This field is required" })
        XCTAssertEqual(events, [])
        XCTAssertEqual(FK.lines.last { $0.hasPrefix("EmailForm") }, "EmailForm nil This field is required")
        FK.values["email"]?.wrappedValue = "x@y.z"
        settle(until: { session.state["contact"]?[key: "email"]?[key: "value"] == .string("x@y.z") })
        XCTAssertEqual(session.state["contact"]?[key: "email"]?[key: "value"], .string("x@y.z"))
        FK.forms["contact"]?.submit("Send", nil)
        settle(until: { events == ["Send|contact"] })
        XCTAssertEqual(events, ["Send|contact"])
        _ = w
    }

    /// A named model that holds itself (a comment and its replies) is referred to by name: the
    /// prompt lists it once, and a parent reads the nested values.
    func testNamedModelHoldsItself() throws {
        let library = OpenUILibrary(root: CommentThread.self, components: [CommentThread.self, Reply.self])
        let spec = try OpenUIValue(json: library.specJSON)
        XCTAssertEqual(spec[key: "components"]?[key: "Reply"]?[key: "signature"]?.stringValue,
                       "Reply(text: string, replies?: Reply[])")
        var errors: [OpenUIError] = []
        let session = OpenUISession(library: library, onError: { errors = $0 })
        session.update(source: "root = CommentThread([Reply(\"a\", [Reply(\"b\", [Reply(\"c\")])]), Reply(\"d\")])",
                       isStreaming: false)
        let w = host(OpenUIView(session: session))
        settle(until: { FK.lines.contains("CommentThread a(b(c)),d") })
        XCTAssertTrue(FK.lines.contains("CommentThread a(b(c)),d"), "\(FK.lines)")
        XCTAssertEqual(errors, [])
        _ = w
    }
}

/// A comment and its replies.
@OpenUIModel
struct Reply {
    var text: String
    var replies: [Reply] = []
    func outline() -> String { replies.isEmpty ? text : "\(text)(\(replies.map { $0.outline() }.joined(separator: ",")))" }
}

/// A comment thread.
@OpenUIComponent
struct CommentThread: View {
    var comments: [Reply]
    var body: some View {
        let _ = FK.lines.append("CommentThread " + comments.map { $0.outline() }.joined(separator: ","))
        Text("thread")
    }
}

/// Load a series (a tool cannot return a named model).
@OpenUITool(returns: Series.self)
struct LoadSeries { var name: String }
#endif

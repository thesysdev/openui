// Parity with react-lang through the real renderer: a parent reading its children's types and
// props, children lists drawn as react's renderNode draws them, a statement listed twice, union
// cases seen by the observer, String coercion, function errors, onError and query loading. Each
// expected value is what react-lang (on lang-core) does for the same program.
#if os(macOS)
import AppKit
@testable import OpenUI
import SwiftUI
import Vision
import XCTest

@MainActor enum PT {
    static var lines: [String] = []
    static var actions: [String: OpenUIActionPlan] = [:]
    static func reset() { lines = []; actions = [:] }
}

/// A card of children.
@OpenUIName("Card")
@OpenUIComponent
struct PTCard: View {
    var children: OpenUIChildren
    var body: some View { VStack(alignment: .leading) { children } }
}

/// A title.
@OpenUIName("Title")
@OpenUIComponent
struct PTTitle: View {
    var text: String
    var body: some View {
        let _ = PT.lines.append("Title \(text)")
        Text(text)
    }
}

/// A button.
@OpenUIName("Btn")
@OpenUIComponent
struct PTButton: View {
    var label: String
    var action: OpenUIActionPlan?
    var body: some View {
        let _ = PT.actions[label] = action
        Text(label)
    }
}

/// Inspects its children's types and a Title child's props (react Popover: `child.typeName`).
@OpenUIName("Popover")
@OpenUIComponent
struct PTPopover: View {
    var children: OpenUIChildren
    var body: some View {
        let kinds = children.compactMap { entry -> String? in
            guard case .child(let c) = entry else { return nil }
            return "\(c.typeName)(\(c.component(PTTitle.self)?.text ?? "-"))"
        }
        let _ = PT.lines.append("Popover " + kinds.joined(separator: ","))
        VStack(alignment: .leading) { children }
    }
}

/// One tab.
@OpenUIName("Tab")
@OpenUIComponent
struct PTTab: View {
    var label: String
    var content: OpenUIChildren
    var body: some View { VStack(alignment: .leading) { content } }
}

/// Tabs over Tab children, read by props (react Tabs: `child.props.label`).
@OpenUIName("Tabs")
@OpenUIComponent
struct PTTabs: View {
    var tabs: OpenUIChildren
    var body: some View {
        let tabs = self.tabs.compactMap { entry -> PTTab? in
            guard case .child(let c) = entry else { return nil }
            return c.component(PTTab.self)
        }
        let _ = PT.lines.append("Tabs " + tabs.map(\.label).joined(separator: ","))
        VStack(alignment: .leading) {
            Text(tabs.map(\.label).joined(separator: " and "))
            if let first = tabs.first { first.content }
        }
    }
}

/// Any children, typed (`z.array(z.any())` read as entries).
@OpenUIName("Nodes")
@OpenUIComponent
struct PTNodes: View {
    var kids: [OpenUIEntry]
    var body: some View { VStack(alignment: .leading) { ForEach(kids.indices, id: \.self) { kids[$0] } } }
}

/// A child: a component or a text (`tagSchemaId(z.any(), "Node")`).
@OpenUIName("Node")
@OpenUIModel
enum PTNode { case entry(OpenUIEntry) }

/// Any children through a named union.
@OpenUIName("NodeList")
@OpenUIComponent
struct PTNodeList: View {
    var kids: [PTNode]
    var body: some View {
        let _ = PT.lines.append("NodeList " + kids.map { node -> String in
            switch node {
            case .entry(.scalar(let v)): return "scalar(\(v.displayString))"
            case .entry(.child(let c)): return "child(\(c.typeName))"
            }
        }.joined(separator: ","))
        VStack(alignment: .leading) {
            ForEach(kids.indices, id: \.self) { i in
                switch kids[i] { case .entry(let e): e }
            }
        }
    }
}

/// Titles, typed.
@OpenUIName("Titles")
@OpenUIComponent
struct PTTitles: View {
    var titles: [PTTitle]
    var body: some View { VStack(alignment: .leading) { ForEach(titles.indices, id: \.self) { titles[$0] } } }
}

/// Any value, drawn as react's renderNode.
@OpenUIName("Value")
@OpenUIComponent
struct PTValue: View {
    var value: OpenUIValue
    var body: some View { VStack(alignment: .leading) { OpenUIRender(value) } }
}

/// A title or a text (a union with a component case).
@OpenUIModel
enum PTLead { case title(PTTitle); case text(String) }

/// An object holding a union.
@OpenUIModel(.inline)
struct PTSlot { var lead: PTLead }

/// Union cases in a prop, an array, an object and an array of objects.
@OpenUIName("Row")
@OpenUIComponent
struct PTRow: View {
    var lead: PTLead
    var more: [PTLead]
    var slot: PTSlot?
    var slots: [PTSlot]?
    var body: some View {
        let leads = [lead] + more + [slot?.lead].compactMap { $0 } + (slots ?? []).map(\.lead)
        VStack(alignment: .leading) {
            ForEach(leads.indices, id: \.self) { i in
                switch leads[i] {
                case .title(let t): t
                case .text(let s): Text(s)
                }
            }
        }
    }
}

@MainActor final class PTObserver: OpenUIRenderObserver {
    var mounts: [String] = []
    var renders: [String] = []
    var mountedNodes: [String: Set<OpenUINodeID>] = [:]
    func name(_ info: OpenUINodeInfo) -> String {
        info.typeName + (info.props.first { $0.name == "text" }.map { " " + $0.value.displayString } ?? "")
    }
    func didRender(_ node: OpenUIRenderedNode) { renders.append(name(node.info)) }
    func didMount(_ node: OpenUINodeInfo) { mounts.append(name(node)); mountedNodes[name(node), default: []].insert(node.id) }
    func didUnmount(_ node: OpenUINodeInfo) {}
}

/// Always throws.
@OpenUIName("Boom")
@OpenUIFunction
struct PTBoom {
    var x: Double
    struct Failure: Error, LocalizedError { var errorDescription: String? { "boom" } }
    nonisolated func callAsFunction() throws -> Double { throw Failure() }
}

/// A ratio, null for a zero divisor.
@OpenUIName("Ratio")
@OpenUIFunction
struct PTRatio {
    var a: Double
    var b: Double
    nonisolated func callAsFunction() -> Double? { b == 0 ? nil : a / b }
}

struct PTDown: Error, LocalizedError { var errorDescription: String? { "down" } }

/// The lines of text in `image`, by Vision's accurate OCR. A virtual Mac without the Neural Engine (a
/// hosted CI runner) cannot run it (`nilError`); the test is skipped there, since fast recognition
/// drops short numbers and first letters.
func recognizedText(_ image: CGImage) throws -> [String] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    do {
        try VNImageRequestHandler(cgImage: image, orientation: .up).perform([request])
    } catch {
        throw XCTSkip("accurate text recognition cannot run on this machine (\(error)); the drawn text is not checked")
    }
    return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
}

@MainActor
class ParityCase: XCTestCase {
    override func setUp() { MainActor.assumeIsolated { PT.reset() } }

    func settle(_ s: Double = 0.2) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }

    /// Draws `session` and waits until `drawn` holds; with no condition (an error sequence recorded
    /// as it comes, or text read by OCR) it waits a fixed time.
    func host(_ session: OpenUISession, _ observer: (any OpenUIRenderObserver)? = nil, until drawn: (() -> Bool)? = nil) -> NSWindow {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.appearance = NSAppearance(named: .aqua)
        let view = OpenUIView(session: session).openUIRenderObserver(observer)
            .frame(width: 358, height: 600, alignment: .topLeading).background(Color.white).environment(\.colorScheme, .light)
        window.contentView = NSHostingView(rootView: view)
        window.orderFront(nil)
        if let drawn { settle(until: drawn) } else { settle() }
        return window
    }

    /// The window's text, by OCR.
    func visibleText(_ window: NSWindow) throws -> [String] {
        let view = try XCTUnwrap(window.contentView)
        view.layoutSubtreeIfNeeded()
        let rep = try XCTUnwrap(view.bitmapImageRepForCachingDisplay(in: view.bounds))
        view.cacheDisplay(in: view.bounds, to: rep)
        return try recognizedText(try XCTUnwrap(rep.cgImage))
    }

    /// Renders a settled program; returns the window's text and the observer.
    func render(_ library: OpenUILibrary, _ program: String) throws -> (text: [String], observer: PTObserver, window: NSWindow) {
        let observer = PTObserver()
        let session = OpenUISession(library: library, toolProvider: OpenUITools(["lookup": { _ in .number(1) }]))
        session.update(source: program, isStreaming: false)
        let w = host(session, observer)
        return (try visibleText(w), observer, w)
    }
}

/// Items 1 to 5 through the renderer; the expected text is what react-lang renders for the program.
final class ChildrenParityTests: ParityCase {
    static let library = OpenUILibrary(root: PTCard.self, components: [
        PTCard.self, PTTitle.self, PTButton.self, PTPopover.self, PTTab.self, PTTabs.self, PTNodes.self, PTNodeList.self,
        PTTitles.self, PTValue.self, PTRow.self,
    ])

    /// Item 1: a parent reads a child's type (Popover) and a child's props (Tabs) at run time.
    func testParentReadsChildTypeAndProps() throws {
        let r = try render(Self.library, """
            root = Card([p, t])
            p = Popover([Title("Hello"), Btn("Go now")])
            t = Tabs([Tab("One", [Title("first")]), Tab("Two", [Title("second")])])
            """)
        XCTAssertTrue(PT.lines.contains("Popover Title(Hello),Btn(-)"), "\(PT.lines)")
        XCTAssertTrue(PT.lines.contains("Tabs One,Two"), "\(PT.lines)")
        XCTAssertEqual(r.text, ["Hello", "Go now", "One and Two", "first"])
    }

    /// Item 2: a typed children list draws as react's renderNode: `[Title("a"), ["b", Title("c")],
    /// null, 2.5, true, {k: 1}]` renders "abc2.5true" in react-lang (nested array in place, null
    /// and the object nothing, scalars as text).
    func testTypedChildrenListDrawsAsRenderNode() throws {
        let program = "root = Card([n, l])\nn = Nodes([Title(\"apple\"), [\"banana\", Title(\"cherry\")], null, 2.5, true, {k: 1}])\n"
            + "l = NodeList([Title(\"damson\"), [\"elder\", [Title(\"fig tree\")]], null])\n"
        let r = try render(Self.library, program)
        XCTAssertEqual(r.text, ["apple", "banana", "cherry", "2.5", "true", "damson", "elder", "fig tree"])
        XCTAssertTrue(PT.lines.contains("NodeList child(Title),scalar(elder),child(Title)"), "\(PT.lines)")
        XCTAssertEqual(r.observer.mounts.filter { $0.hasPrefix("Title") }.sorted(),
                       ["Title apple", "Title cherry", "Title damson", "Title fig tree"])
    }

    /// Item 3: a statement listed twice draws twice (react keys by position): "xx" in react-lang,
    /// through children, a typed list, a children list and renderNode.
    func testAStatementListedTwiceDrawsTwice() throws {
        for (list, kind) in [("Card(items)", "children"), ("Titles(items)", "typed"), ("Nodes(items)", "entries"),
                             ("Value(items)", "render")] {
            PT.reset()
            let r = try render(Self.library, "root = Card([v])\nv = \(list)\nitems = [a, a]\na = Title(\"twice\")\n")
            XCTAssertEqual(r.text, ["twice", "twice"], kind)
            XCTAssertEqual(r.observer.mounts.filter { $0 == "Title twice" }.count, 2, "\(kind): \(r.observer.mounts)")
            XCTAssertEqual(r.observer.mountedNodes["Title twice"]?.count, 2, "two nodes, not one drawn twice: \(kind)")
            XCTAssertEqual(PT.lines.filter { $0 == "Title twice" }.count, 2, "\(kind): \(PT.lines)")
        }
    }

    /// Item 4: a component in a union case (a prop, an array, an object field, an array of objects)
    /// is mounted and rendered under the observer.
    func testUnionCaseComponentsAreObserved() throws {
        let r = try render(Self.library, """
            root = Card([r])
            r = Row(Title("prop"), [Title("array"), "text"], {lead: Title("object")}, [{lead: Title("objects")}])
            """)
        XCTAssertEqual(r.text, ["prop", "array", "text", "object", "objects"])
        for name in ["Title prop", "Title array", "Title object", "Title objects"] {
            XCTAssertTrue(r.observer.mounts.contains(name), "\(name): \(r.observer.mounts)")
            XCTAssertTrue(r.observer.renders.contains(name), "\(name): \(r.observer.renders)")
        }
    }

    /// Item 5: a number or boolean reaching a String prop (from state; a literal is a parse error)
    /// reads as JavaScript `String(x)`: react-lang renders 42, 1.5, 1e+21, true, false.
    func testNumberAndBoolInAStringPropAreText() throws {
        let r = try render(Self.library, """
            $a = 42
            $b = 1.5
            $c = 1e21
            $d = true
            $e = false
            root = Card([Title($a), Title($b), Title($c), Title($d), Title($e)])
            """)
        XCTAssertEqual(PT.lines.filter { $0.hasPrefix("Title") }, ["Title 42", "Title 1.5", "Title 1e+21", "Title true", "Title false"])
        XCTAssertEqual(r.text, ["42", "1.5", "1e+21", "true", "false"])
    }
}

/// Items 6 and 8: function results as lang-core has them.
final class FunctionParityTests: ParityCase {
    /// Item 8: `-> Double?` is zod `z.number().nullable()`: lang-core prints the signature
    /// `Ratio(a: number, b: number) → number` and the returns schema `anyOf [number, null]`
    /// (react-lang createLibrary + toSpec), and a null result is valid (no error).
    func testNullableReturnMatchesLangCore() throws {
        let library = OpenUILibrary(root: PTCard.self, components: [PTCard.self, PTTitle.self], functions: [PTRatio.self])
        let spec = try XCTUnwrap(try JSONSerialization.jsonObject(with: Data(library.specJSON.utf8)) as? [String: Any])
        let function = try XCTUnwrap((spec["functions"] as? [String: Any])?["Ratio"] as? [String: Any])
        XCTAssertEqual(function["signature"] as? String, "Ratio(a: number, b: number) \u{2192} number")
        let schema = try XCTUnwrap(((spec["schema"] as? [String: Any])?["functions"] as? [String: Any])?["Ratio"] as? [String: Any])
        let returns = try XCTUnwrap(schema["returns"])
        let data = try JSONSerialization.data(withJSONObject: returns, options: [.sortedKeys])
        XCTAssertEqual(String(decoding: data, as: UTF8.self), #"{"anyOf":[{"type":"number"},{"type":"null"}]}"#)
        var errors: [[OpenUIError]] = []
        let session = OpenUISession(library: library, onError: { errors.append($0) })
        session.update(source: "$x = @Ratio(1, 0)\nroot = Card([Title(\"r\" + $x)])", isStreaming: false)
        let w = host(session, until: { !errors.isEmpty })
        XCTAssertEqual(errors.last, [], "\(errors)")
        _ = w
    }
}

/// A column of any children (`Col(children: Node[])`, drawn with renderNode).
@OpenUIName("Col")
@OpenUIComponent
struct PTCol: View {
    var children: [PTNode]
    var body: some View {
        // What react's renderNode(props.children) puts in the DOM, as text.
        let _ = PT.lines.append("Col " + children.map { node -> String in
            switch node {
            case .entry(.scalar(let v)): return v.displayString
            case .entry(.child(let c)):
                if let t = c.component(PTText.self) { return "[text \(t.text)]" }
                if let t = c.component(PTTag.self) { return "[tag \(t.label)]" }
                return "?"
            }
        }.joined())
        VStack(alignment: .leading) {
            ForEach(children.indices, id: \.self) { i in
                switch children[i] { case .entry(let e): e }
            }
        }
    }
}

/// A text.
@OpenUIName("Text")
@OpenUIComponent
struct PTText: View {
    var text: String
    var body: some View {
        let _ = PT.lines.append("Text \(text)")
        Text("[text \(text)]")
    }
}

/// A tag.
@OpenUIName("Tag")
@OpenUIComponent
struct PTTag: View {
    var label: String
    var body: some View {
        let _ = PT.lines.append("Tag \(label)")
        Text("[tag \(label)]")
    }
}

/// A list nested in a typed `Node[]` (lang-core `tagSchemaId(z.any(), "Node")`). react-lang 1.2
/// with `Col` drawing `renderNode(props.children)` (Text and Tag drawing `[text a]`, `[tag c]`):
/// `root = Col([Text("a"), ["b", Tag("c")], null])` draws "[text a]b[tag c]" (the nested list's
/// items in place, null nothing) and calls onError once, with no errors.
final class NestedListParityTests: ParityCase {
    static let library = OpenUILibrary(root: PTCol.self, components: [PTCol.self, PTText.self, PTTag.self])

    func testNestedListInTypedNodesDrawsAsReact() throws {
        let spec = try XCTUnwrap(try JSONSerialization.jsonObject(with: Data(Self.library.specJSON.utf8)) as? [String: Any])
        XCTAssertEqual(((spec["components"] as? [String: Any])?["Col"] as? [String: Any])?["signature"] as? String,
                       "Col(children: Node[])")
        var errors: [[OpenUIError]] = []
        let session = OpenUISession(library: Self.library, onError: { errors.append($0) })
        session.update(source: "root = Col([Text(\"a\"), [\"b\", Tag(\"c\")], null])\n", isStreaming: false)
        let w = host(session, until: { PT.lines.contains("Text a") && PT.lines.contains("Tag c") && !errors.isEmpty })
        XCTAssertEqual(PT.lines.filter { $0.hasPrefix("Col ") }.last, "Col [text a]b[tag c]", "\(PT.lines)")
        XCTAssertTrue(PT.lines.contains("Text a") && PT.lines.contains("Tag c"), "\(PT.lines)")
        XCTAssertEqual(errors, [[]])
        _ = w
    }
}

/// Item 7: onError, per scenario, against react-lang's calls (phase and list).
final class OnErrorParityTests: ParityCase {
    static let library = OpenUILibrary(root: PTCard.self, components: [PTCard.self, PTTitle.self, PTButton.self], functions: [PTBoom.self])
    static let tools = OpenUITools(["fail": { _ in throw PTDown() }, "lookup": { _ in .number(1) }])

    static let scenarios: [(String, String)] = [
        ("functionThrows", "root = Card([Title(\"a\"), @Boom(1)])"),
        ("unknownComponent", "root = Card([Nope(\"x\")])"),
        ("unknownFunction", "root = Card([@Nope(1)])"),
        ("missingRequired", "root = Card([Title()])"),
        ("nullRequired", "root = Card([Title(null)])"),
        ("typeMismatch", "root = Card([Title([\"a\"])])"),
        ("numberToString", "root = Card([Title(5)])"),
        ("toolError", "q = Query(\"fail\", {}, null)\nroot = Card([q])"),
        ("toolNotFound", "q = Query(\"missing\", {}, null)\nroot = Card([q])"),
        ("parseIncomplete", "root = Card([Title(\"a\""),
        ("parseGarbage", "hello there"),
        ("noRoot", "t = Title(\"x\")"),
        ("queryCycle", "a = Query(\"lookup\", {x: b}, null)\nb = Query(\"lookup\", {x: a}, null)\nroot = Card([a, b])"),
        ("actionUnknownStep", "root = Card([Btn(\"go\", Action([Title(\"x\")]))])"),
        ("actionMutationFails", "m = Mutation(\"fail\", {})\nroot = Card([Btn(\"go\", Action([@Run(m)]))])"),
    ]

    /// What react-lang delivers for each scenario (react-onerror.json from a react-lang Renderer run:
    /// the same program streamed in two pieces, settled, rendered again, the button pressed twice).
    static let expected: [String: [String]] = [
        "functionThrows": ["settled [runtime-error|runtime|root|Card|-|-|Evaluating prop \"children\" on Card failed: @Boom threw: boom|Check the expression used for prop \"children\"]"],
        "unknownComponent": ["settled [unknown-component|parser|root|Nope|-|-|Unknown component \"Nope\" — not found in catalog or builtins. Available components: Card, Title, Btn|Available components: Card, Title, Btn]"],
        "unknownFunction": ["settled [unknown-function|parser|root|Nope|-|-|Unknown function \"@Nope\": not a built-in or action step. The call evaluates to null|-]"],
        "missingRequired": ["settled [missing-required|parser|root|Title|/text|-|missing required field \"/text\" — signature: Title(text*: string)|Signature: Title(text*) — * marks required]"],
        "nullRequired": ["settled [null-required|parser|root|Title|/text|-|required field \"/text\" cannot be null — signature: Title(text*: string)|Signature: Title(text*) — * marks required]"],
        "typeMismatch": ["settled [type-mismatch|parser|root|Title|/text|-|field \"/text\" expects string but got array|-]"],
        "numberToString": ["settled [type-mismatch|parser|root|Title|/text|-|field \"/text\" expects string but got number|-]"],
        "toolError": ["settled []", "settled [tool-error|query|q|Query|-|fail|Query \"fail\" failed: down|-]"],
        "toolNotFound": ["settled []", "settled [tool-not-found|query|q|Query|-|missing|Query tool \"missing\" not found|Available tools: fail, lookup]"],
        "parseIncomplete": ["settled []"],
        "parseGarbage": ["settled [parse-failed|parser|-|-|-|-|Response could not be parsed as valid openui-lang|The entire response must be valid openui-lang code starting with root = Card(...)]"],
        "noRoot": ["settled [no-root|parser|-|Card|-|-|No root statement, and no statement calls the root component Card|-]"],
        "queryCycle": ["settled [query-cycle|parser|a|Query|-|-|Queries a, b read each other's results, so none of them can run first. They do not run|-]"],
        "actionUnknownStep": ["settled []"],
        "actionMutationFails": ["settled []", "press [tool-error|mutation|m|Mutation|-|fail|Mutation \"fail\" failed: down|-]"],
    ]

    /// The calls, as `phase code|source|statementId|component|path|toolName|message|hint` lines.
    func run(_ program: String) -> [String] {
        final class Calls { var phase = "streaming"; var list: [String] = [] }
        let calls = Calls()
        let session = OpenUISession(library: Self.library, toolProvider: Self.tools, onError: { errors in
            calls.list.append(calls.phase + " [" + errors.map { e in
                [e.code.rawValue, e.source.rawValue, e.statementId ?? "-", e.component ?? "-", e.path ?? "-", e.toolName ?? "-",
                 e.message, e.hint ?? "-"].joined(separator: "|")
            }.joined(separator: " ; ") + "]")
        })
        let half = String(program.prefix(program.count / 2))
        session.update(source: half, isStreaming: true)
        let w = host(session)
        session.update(source: program, isStreaming: true)
        settle()
        calls.phase = "settled"
        session.update(source: program, isStreaming: false)
        settle()
        calls.phase = "rerender"
        session.update(source: program, isStreaming: false)
        settle()
        if let press = PT.actions["go"] {
            calls.phase = "press"
            press()
            settle()
            calls.phase = "press2"
            press()
            settle()
        }
        _ = w
        return calls.list
    }

    func testOnErrorMatchesReact() {
        for (name, program) in Self.scenarios {
            PT.reset()
            XCTAssertEqual(run(program), Self.expected[name], name)
        }
    }
}
#endif

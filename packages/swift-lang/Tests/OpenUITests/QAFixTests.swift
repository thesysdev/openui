// Regression tests for the human QA of PR #1798 (issues 4, 29-38): each reproduces the reported
// failure through the session or a hosted view.
#if os(macOS)
import AppKit
@_spi(OpenUIApp) @testable import OpenUI
@testable import OpenUIApp
import SwiftUI
import XCTest

@MainActor enum QA {
    static var series: QASeries?
    static var openURL: OpenURLAction?
    static func reset() { series = nil; openURL = nil }
}

/// Labels or numbers (a union with two array cases).
@OpenUIModel
enum QASeries: Equatable {
    case labels([String])
    case values([Double])
}

/// A chart of a series.
@OpenUIName("Chart")
@OpenUIComponent
struct QAChart: View {
    var data: QASeries
    var body: some View {
        let _ = QA.series = data
        Text("chart")
    }
}

/// Keeps the `openURL` action its view sees, as an app's own `Link` uses it.
@OpenUIName("Call")
@OpenUIComponent
struct QACall: View {
    var label: String
    @Environment(\.openURL) private var openURL
    var body: some View {
        let _ = QA.openURL = openURL
        Text(label)
    }
}

/// Lines of text only (a typed slot).
@OpenUIName("Lines")
@OpenUIComponent
struct QALines: View {
    var items: [RFText]
    var body: some View { VStack { ForEach(items.indices, id: \.self) { items[$0] } } }
}

public enum QAOuter {}

public extension QAOuter {
    /// A component declared in a public extension (it did not compile: the generated members were
    /// not public).
    @OpenUIName("Badge")
    @OpenUIComponent
    struct Badge: View {
        var label: String
        public var body: some View { Text(label) }
    }
}

final class QAFixTests: ParityCase {
    static let library = OpenUILibrary(root: RFStack.self, components: [
        RFStack.self, RFText.self, RFNote.self, RFForm.self, RFAny.self, QAChart.self, QACall.self, QAOuter.Badge.self, QALines.self,
    ])

    // MARK: Kotlin 57

    /// A component in a typed slot that does not list it is not drawn and is reported as a
    /// `type-mismatch` warning (it used to vanish silently).
    func testWrongChildInATypedSlotIsReported() {
        var errors: [OpenUIError] = []
        let session = OpenUISession(library: Self.library, onError: { errors = $0 })
        session.update(source: "root = Stack([l])\nl = Lines([Text(\"a\"), Chart([1])])", isStreaming: false)
        let w = host(session, until: { !errors.isEmpty })
        let warning = errors.first { $0.severity == .warning }
        XCTAssertEqual(warning?.message, "Component \"Lines\": prop \"items\" got component Chart, which fits none of its types; it is not drawn")
        XCTAssertEqual(warning?.statementId, "l")
        XCTAssertEqual(warning?.path, "items")
        _ = w
    }

    // MARK: 37

    func testComponentInAPublicExtension() {
        let session = OpenUISession(library: Self.library)
        session.update(source: "root = Stack([Badge(\"new\")])", isStreaming: false)
        XCTAssertEqual(session.root?.children.values.map(\.typeName), ["Badge"])
    }

    override func setUp() {
        super.setUp()
        MainActor.assumeIsolated { RF.reset(); QA.reset() }
    }

    // MARK: 29

    /// An edit that adds a form above a filled one, then reorders them, keeps each form's values:
    /// state is keyed by the form's name (react-lang `formState[name]`), not its position.
    func testFormStateFollowsTheNameNotThePosition() {
        let session = OpenUISession(library: Self.library)
        session.update(source: "root = Stack([Form(\"b\", [Note(\"x\")])])", isStreaming: false)
        let w = host(session, until: { RF.notes["x"] != nil })
        RF.notes["x"]?.wrappedValue = "Bob"
        settle(until: { session.state.json == #"{"b":{"x":{"value":"Bob"}}}"# })

        session.update(source: "root = Stack([Form(\"a\", [Note(\"y\")]), Form(\"b\", [Note(\"x\")])])", isStreaming: false)
        settle(until: { RF.notes["y"] != nil })
        settle()
        XCTAssertEqual(RF.notes["x"]?.wrappedValue, "Bob", "the added form above does not empty b")
        XCTAssertNil(RF.notes["y"]?.wrappedValue)
        RF.notes["y"]?.wrappedValue = "Ann"
        settle(until: { session.state.json == #"{"b":{"x":{"value":"Bob"}},"a":{"y":{"value":"Ann"}}}"# })

        session.update(source: "root = Stack([Form(\"b\", [Note(\"x\")]), Form(\"a\", [Note(\"y\")])])", isStreaming: false)
        settle()
        XCTAssertEqual(RF.notes["x"]?.wrappedValue, "Bob", "reordered")
        XCTAssertEqual(RF.notes["y"]?.wrappedValue, "Ann", "reordered")
        XCTAssertEqual(session.state.json, #"{"b":{"x":{"value":"Bob"}},"a":{"y":{"value":"Ann"}}}"#)
        _ = w
    }

    // MARK: 30

    /// a -> b -> a while the first call for a is slow: the late, older response does not replace the
    /// newer one for the same arguments.
    func testAnOlderResponseDoesNotOverwriteANewerOne() {
        let calls = ToolCalls()
        let tools = OpenUITools(["search": { args in
            let n = await MainActor.run { calls.count += 1; return calls.count }
            if n == 1 { try await Task.sleep(for: .milliseconds(800)) }
            return .string("\(args[key: "s"]?.stringValue ?? "")#\(n)")
        }])
        let session = OpenUISession(library: Self.library, toolProvider: tools)
        session.update(source: "$s = \"a\"\nq = Query(\"search\", {s: $s}, null)\nroot = Stack([Any(q)])", isStreaming: false)
        let w = host(session, until: { calls.count == 1 })
        func result() -> String? { session.queries.snapshot.results["q"]?.stringValue }

        session.transaction { session.writeState("$s", .string("b")) }
        settle(until: { result() == "b#2" })
        XCTAssertEqual(result(), "b#2")
        session.transaction { session.writeState("$s", .string("a")) }
        settle(until: { result() == "a#3" })
        XCTAssertEqual(result(), "a#3")
        settle(1.2) // the first call for a settles
        XCTAssertEqual(result(), "a#3", "the older response for a is dropped")
        XCTAssertFalse(session.query.isLoading)
        _ = w
    }

    // MARK: 31

    /// A refresh interval past what a duration holds (1e19 s) used to crash the process; it is clamped
    /// to `maximumRefresh`. A negative or non-number interval does not poll and is reported.
    func testHugeRefreshIntervalIsClamped() {
        XCTAssertEqual(QueryManager.pollInterval(1e19).seconds, QueryManager.maximumRefresh)
        XCTAssertEqual(QueryManager.pollInterval(.infinity).seconds, QueryManager.maximumRefresh)
        XCTAssertEqual(QueryManager.pollInterval(0.001).seconds, QueryManager.minimumRefresh)
        XCTAssertEqual(QueryManager.pollInterval(30).seconds, 30)
        XCTAssertEqual(QueryManager.pollInterval(0).seconds, 0)
        XCTAssertFalse(QueryManager.pollInterval(nil).invalid)
        XCTAssertTrue(QueryManager.pollInterval(-5).invalid)
        XCTAssertTrue(QueryManager.pollInterval(.nan).invalid)

        let calls = ToolCalls()
        var errors: [OpenUIError] = []
        let tools = OpenUITools(["t": { _ in await MainActor.run { calls.count += 1 }; return .number(1) }])
        let session = OpenUISession(library: Self.library, toolProvider: tools, onError: { errors = $0 })
        session.update(source: "q = Query(\"t\", {}, 0, 1e19)\nr = Query(\"t\", {n: 1}, 0, -5)\nroot = Stack([Any(q), Any(r)])",
                       isStreaming: false)
        let w = host(session, until: { calls.count == 2 })
        settle(0.3)
        XCTAssertEqual(calls.count, 2, "fetched once each, no early poll")
        XCTAssertEqual(errors.map(\.statementId), ["r"], "\(errors)")
        XCTAssertEqual(errors.first?.code, .runtimeError)
        _ = w
    }

    // MARK: 32

    /// A union with two array cases takes the case every item fits (zod's first match), not the
    /// first array case with the items of another type dropped.
    func testUnionWithTwoArrayCasesPicksTheMatchingOne() {
        XCTAssertEqual(QASeries._openUIMake(.array([.number(1), .number(2), .number(3)])), .values([1, 2, 3]))
        XCTAssertEqual(QASeries._openUIMake(.array([.string("a")])), .labels(["a"]))

        var errors: [OpenUIError] = []
        let session = OpenUISession(library: Self.library, onError: { errors = $0 })
        session.update(source: "root = Stack([Chart([1, 2, 3])])", isStreaming: false)
        let w = host(session, until: { QA.series == .values([1, 2, 3]) })
        XCTAssertEqual(QA.series, .values([1, 2, 3]), "\(errors)")
        _ = w
    }

    // MARK: 34

    /// A component's own `tel:` link reaches the app's `openURL` around `OpenUIView`; a web link
    /// is still an `.openURL` action event.
    func testAppsOwnNonWebLinksReachTheOuterOpenURL() {
        var opened: [URL] = []
        var events: [OpenUIActionEvent] = []
        let session = OpenUISession(library: Self.library, onAction: { events.append($0) })
        session.update(source: "root = Stack([Call(\"Call\")])", isStreaming: false)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).frame(width: 358)
            .environment(\.openURL, OpenURLAction { url in opened.append(url); return .handled }))
        window.orderFront(nil)
        settle(until: { QA.openURL != nil })
        QA.openURL?(URL(string: "tel:+449999")!)
        QA.openURL?(URL(string: "mailto:a@b.c")!)
        QA.openURL?(URL(string: "https://example.com")!)
        settle()
        XCTAssertEqual(opened.map(\.absoluteString), ["tel:+449999", "mailto:a@b.c"])
        XCTAssertEqual(events.count, 1)
        if case .openURL(let url, _)? = events.first { XCTAssertEqual(url.absoluteString, "https://example.com") } else { XCTFail("\(events)") }
        _ = window
    }

    // MARK: 35

    /// A text field bound to a number or boolean `$variable` shows the value as text (react-ui Input
    /// shows `String(value)`); the variable keeps its type until the user edits.
    func testTextFieldShowsANumberOrBooleanVariable() {
        let session = OpenUISession(library: Self.library)
        session.update(source: "$qty = 1\n$on = true\nroot = Stack([Form(\"f\", [Note(\"x\", null, $qty), Note(\"y\", null, $on)])])",
                       isStreaming: false)
        let w = host(session, until: { RF.notes["x"] != nil && RF.notes["y"] != nil })
        XCTAssertEqual(RF.notes["x"]?.wrappedValue, "1")
        XCTAssertEqual(RF.notes["y"]?.wrappedValue, "true")
        XCTAssertEqual(session.state.json, #"{"$qty":1,"$on":true}"#)
        _ = w
    }

    // MARK: 38

    /// Rules are checked in the order the model wrote them (react-lang `parseStructuredRules`
    /// reads the object's order), so the first message matches React.
    func testRulesAreCheckedInWrittenOrder() {
        let written = OpenUIValue.record([("minLength", .number(5)), ("email", .bool(true))])
        let rules = OpenUIRules._openUIMake(written)!
        XCTAssertEqual(langValidate(.string("ab"), rules: rules.openUIValue), "Must be at least 5 characters")
        let other = OpenUIRules._openUIMake(.record([("email", .bool(true)), ("minLength", .number(5))]))!
        XCTAssertEqual(langValidate(.string("ab"), rules: other.openUIValue), "Please enter a valid email")
    }

    // MARK: 4

    /// A function or tool that fails to decode JSON reports the reason, not the debug dump.
    func testDecodingErrorReadsAsAReason() {
        let corrupted: any Error
        do { _ = try JSONDecoder().decode(Int.self, from: Data("x".utf8)); return XCTFail() } catch { corrupted = error }
        XCTAssertEqual(langErrorMessage(corrupted), "The given data was not valid JSON.")

        struct Row: Decodable { let id: Int }
        let missing: any Error
        do { _ = try JSONDecoder().decode([Row].self, from: Data(#"[{"id":1},{}]"#.utf8)); return XCTFail() } catch { missing = error }
        XCTAssertEqual(langErrorMessage(missing), "No value for key \"id\" at 1")
    }
}
#endif

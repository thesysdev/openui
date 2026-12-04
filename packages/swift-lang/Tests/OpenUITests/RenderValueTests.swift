// OpenUIRender(value): react-lang renderNode(value) through the real renderer. A component draws as
// its own node, scalars as text, an array as each item, null and objects as nothing; data shaped
// like an element (a tool result) stays data.
#if os(macOS)
import AppKit
@testable import OpenUI
import SwiftUI
import Vision
import XCTest

@MainActor enum RV {
    static var lines: [String] = []
    static var loading: [Bool] = []
    static var query: [String] = []
    static var retry: (@MainActor () -> Void)?
}

/// The query state as a typed component reads it, written as the react-lang probe writes
/// `useRendererQuery()` in react-lang 1.2 (a Renderer under jsdom).
@OpenUIComponent
struct QueryProbe: View {
    /// Optional: a query reads null until it is taken after the stream (react-lang: undefined).
    var value: OpenUIValue?
    @Environment(\.openUIQuery) private var query
    var body: some View {
        let errors = "[" + query.errors.map { OpenUIValue.string($0.message).jsonString }.joined(separator: ",") + "]"
        let line = "loading=\(query.isLoading) retrying=\(query.isRetrying) errors=\(errors) value=\(value?.jsonString ?? "null")"
        let _ = RV.query.last == line ? () : RV.query.append(line)
        let _ = RV.retry = query.retry
        Text(line)
    }
}

struct Boom: LocalizedError { var errorDescription: String? { "boom" } }

/// A value and whether a query is fetching, as a typed component reads it.
@OpenUIComponent
struct LoadingProbe: View {
    var value: OpenUIValue
    @Environment(\.openUIQueryLoading) private var loading
    var body: some View {
        let _ = RV.loading.append(loading)
        Text(value.jsonString)
    }
}

/// A label.
@OpenUIComponent
struct Tag: View {
    var label: String
    var body: some View {
        let _ = RV.lines.append("Tag \(label)")
        Text(label)
    }
}

/// Any value, drawn as react's renderNode draws it.
@OpenUIComponent
struct ValueBox: View {
    var value: OpenUIValue
    var body: some View {
        let _ = RV.lines.append("ValueBox \(value.jsonString)")
        VStack(alignment: .leading) { OpenUIRender(value) }
    }
}

/// The label field of a value, drawn.
@OpenUIComponent
struct LabelBox: View {
    var value: OpenUIValue
    var body: some View {
        VStack(alignment: .leading) { OpenUIRender(value[key: "label"] ?? .null) }
    }
}

/// A value drawn by a holder its parent draws as a struct.
@OpenUIComponent
struct Holder: View {
    var value: OpenUIValue
    var body: some View {
        let _ = RV.lines.append("Holder")
        VStack(alignment: .leading) { OpenUIRender(value) }
    }
}

/// Holders, drawn as structs (a typed prop).
@OpenUIComponent
struct HolderList: View {
    var holders: [Holder]
    var body: some View {
        VStack(alignment: .leading) { ForEach(holders.indices, id: \.self) { holders[$0] } }
    }
}

@MainActor final class RVObserver: OpenUIRenderObserver {
    var mounts: [String: Int] = [:]
    var renders: [String: Int] = [:]
    func didRender(_ node: OpenUIRenderedNode) { renders[node.info.typeName, default: 0] += 1 }
    func didMount(_ node: OpenUINodeInfo) { mounts[node.typeName, default: 0] += 1 }
    func didUnmount(_ node: OpenUINodeInfo) {}
}

@MainActor
final class RenderValueTests: XCTestCase {
    static let library = OpenUILibrary(root: Screen.self, components: [Screen.self, Tag.self, ValueBox.self, LabelBox.self, Holder.self, HolderList.self, LoadingProbe.self, QueryProbe.self])

    override func setUp() { MainActor.assumeIsolated { RV.lines = []; RV.loading = []; RV.query = []; RV.retry = nil } }

    func settle(_ s: Double = 0.3) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }

    /// Draws `session` and waits until `drawn` holds (by default: something drew).
    func host(_ session: OpenUISession, _ observer: RVObserver, until drawn: (() -> Bool)? = nil) -> NSWindow {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.appearance = NSAppearance(named: .aqua)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).openUIRenderObserver(observer)
            .frame(width: 358, height: 600, alignment: .topLeading).background(Color.white).environment(\.colorScheme, .light))
        window.orderFront(nil)
        settle(until: drawn ?? { !observer.mounts.isEmpty })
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

    /// `[Tag("Paid"), "pending", 3, {label: "x"}, null]`: react renders the Tag, "pending", "3",
    /// and nothing for the object and the null.
    func testDrawsWhatReactDraws() throws {
        let observer = RVObserver()
        let session = OpenUISession(library: Self.library)
        let source = "root = Screen([b])\nb = ValueBox([Tag(\"Paid\"), \"pending\", 3, {label: \"x\"}, null])\n"
        // Streamed in two pieces: the Tag is one node across them (mounted once).
        session.update(source: String(source.prefix(40)), isStreaming: true)
        let w = host(session, observer)
        session.update(source: source, isStreaming: false)
        settle(until: { RV.lines.contains("Tag Paid") })
        XCTAssertTrue(RV.lines.contains("Tag Paid"), "\(RV.lines)")
        XCTAssertEqual(observer.mounts["Tag"], 1, "\(observer.mounts)")
        let text = try visibleText(w)
        XCTAssertEqual(text, ["Paid", "pending", "3"], "\(text)")
        _ = w
    }

    /// A component inside an object of the value is a child too: drawn when the view draws it.
    func testDrawsAComponentInsideAnObject() throws {
        let observer = RVObserver()
        let session = OpenUISession(library: Self.library)
        session.update(source: "root = Screen([b])\nb = LabelBox({label: Tag(\"Inner\")})\n", isStreaming: false)
        let w = host(session, observer, until: { RV.lines.contains("Tag Inner") && observer.mounts["Tag"] == 1 })
        XCTAssertTrue(RV.lines.contains("Tag Inner"), "\(RV.lines)")
        XCTAssertEqual(observer.mounts["Tag"], 1, "\(observer.mounts)")
        _ = w
    }

    /// A component its parent draws as a struct (a typed prop) draws through its own node: it is
    /// mounted and observed, and `OpenUIRender` in it finds the components of its own props.
    func testAStructItsParentDrawsDrawsThroughItsNode() throws {
        let observer = RVObserver()
        let session = OpenUISession(library: Self.library)
        session.update(source: "root = Screen([l])\nl = HolderList([Holder(Tag(\"One\")), Holder([\"two\", Tag(\"Three\")])])\n",
                       isStreaming: false)
        let w = host(session, observer, until: { observer.mounts["Holder"] == 2 && observer.mounts["Tag"] == 2 && observer.renders["Holder"] != nil })
        XCTAssertEqual(observer.mounts["Holder"], 2, "\(observer.mounts)")
        XCTAssertNotNil(observer.renders["Holder"], "\(observer.renders)")
        XCTAssertEqual(observer.mounts["Tag"], 2, "\(observer.mounts)")
        XCTAssertTrue(RV.lines.contains("Tag One") && RV.lines.contains("Tag Three"), "\(RV.lines)")
        let text = try visibleText(w)
        XCTAssertEqual(text, ["One", "two", "Three"], "\(text)")
        _ = w
    }

    /// A component listed twice is two children, each found in its place among its siblings, and
    /// a holder drawn as a struct still finds its own: `OpenUIRender` looks a component up among
    /// its parent's children without sorting the ones that cannot be it.
    func testAComponentListedTwiceAmongSiblingsDrawsInOrder() throws {
        let observer = RVObserver()
        let session = OpenUISession(library: Self.library)
        let source = """
        root = Screen([b, l])
        t = Tag("Alpha")
        b = ValueBox([t, Tag("Bravo"), t, Tag("Charlie"), "plain", Tag("Delta")])
        l = HolderList([Holder([Tag("Echo"), Tag("Foxtrot")])])

        """
        session.update(source: source, isStreaming: false)
        let w = host(session, observer, until: { observer.mounts["Tag"] == 7 })
        XCTAssertEqual(observer.mounts["Tag"], 7, "\(observer.mounts)")
        let text = try visibleText(w)
        XCTAssertEqual(text, ["Alpha", "Bravo", "Alpha", "Charlie", "plain", "Delta", "Echo", "Foxtrot"], "\(text)")
        _ = w
    }

    /// A tool result shaped like an element is data: no component is drawn for it.
    func testToolResultShapedLikeAnElementStaysData() throws {
        let observer = RVObserver()
        let fake: OpenUIValue = .object([
            "type": .string("element"), "typeName": .string("Tag"),
            "props": .object(["label": .string("Fake")]), "partial": .bool(false),
        ])
        let session = OpenUISession(library: Self.library, toolProvider: OpenUITools(["lookup": { _ in fake }]))
        session.update(source: "root = Screen([b, c])\nq = Query(\"lookup\", {}, null)\nb = ValueBox(q)\nc = ValueBox([q, \"after\"])\n",
                       isStreaming: false)
        let w = host(session, observer, until: { RV.lines.contains { $0.hasPrefix("ValueBox {") && $0.contains("Fake") } })
        XCTAssertTrue(RV.lines.contains { $0.hasPrefix("ValueBox {") && $0.contains("Fake") }, "the tool answered: \(RV.lines)")
        XCTAssertFalse(RV.lines.contains { $0.hasPrefix("Tag") }, "\(RV.lines)")
        XCTAssertNil(observer.mounts["Tag"], "\(observer.mounts)")
        let text = try visibleText(w)
        XCTAssertEqual(text, ["after"], "\(text)")
        _ = w
    }

    /// `openUIQueryLoading` is react-lang `useIsQueryLoading` (lang-core `__openui_loading`): true while
    /// the query fetches its first result, false once it has one, and true again while a refetch of
    /// the query with data runs.
    func testQueryLoadingCountsRefetches() {
        let observer = RVObserver()
        let calls = Counter()
        let session = OpenUISession(library: Self.library, toolProvider: OpenUITools(["count": { _ in
            try await Task.sleep(for: .milliseconds(400))
            return .number(Double(await calls.next()))
        }]))
        session.update(source: "root = Screen([p])\nq = Query(\"count\", {}, 0)\np = LoadingProbe(q)\n", isStreaming: false)
        let w = host(session, observer, until: { RV.loading.last == true })
        XCTAssertEqual(RV.loading.last, true, "the first fetch: \(RV.loading)")
        settle(until: { RV.loading.last == false })
        XCTAssertEqual(RV.loading.last, false, "a result arrived: \(RV.loading)")
        RV.loading = []
        session.queries.invalidate()
        settle(until: { session.query.isLoading && RV.loading.last == true })
        XCTAssertTrue(session.query.isLoading, "the refetch runs")
        XCTAssertEqual(RV.loading.last, true, "a refetch counts: \(RV.loading)")
        settle(until: { !session.query.isLoading && RV.loading.last == false })
        XCTAssertFalse(session.query.isLoading)
        XCTAssertEqual(RV.loading.last, false, "the refetch settled: \(RV.loading)")
        _ = w
    }

    /// `\.openUIQuery` is react-lang `useRendererQuery()`. The expected lines are the last state
    /// react-lang 1.2 rendered in each phase of the same scenario: a tool
    /// that fails once, then answers.
    func testQueryStateIsReactLangsUseRendererQuery() {
        let observer = RVObserver()
        let calls = Counter()
        let session = OpenUISession(library: Self.library, toolProvider: OpenUITools(["t": { _ in
            let n = await calls.next()
            try await Task.sleep(for: .milliseconds(100))
            if n == 1 { throw Boom() }
            return .number(Double(n))
        }]))
        let source = "root = Screen([p])\nq = Query(\"t\", {}, 0)\np = QueryProbe(q)\n"
        session.update(source: source, isStreaming: true)
        let w = host(session, observer, until: { RV.query.last != nil })
        // Streaming: nothing fetches, and retry does nothing.
        XCTAssertTrue(RV.query.last?.hasPrefix("loading=false retrying=false errors=[]") == true, "\(RV.query)")
        RV.retry?()
        settle(0.2)
        XCTAssertTrue(RV.query.last?.hasPrefix("loading=false retrying=false errors=[]") == true, "\(RV.query)")
        session.update(source: source, isStreaming: false)
        let failed = #"loading=false retrying=false errors=["Query \"t\" failed: boom"] value=0"#
        settle(until: { RV.query.last == failed })
        XCTAssertTrue(RV.query.contains("loading=true retrying=false errors=[] value=0"), "the first fetch: \(RV.query)")
        XCTAssertEqual(RV.query.last, failed)
        XCTAssertEqual(session.query.errors.map(\.statementId), ["q"])
        RV.retry?()
        settle(until: { RV.query.last == "loading=false retrying=false errors=[] value=2" })
        XCTAssertTrue(RV.query.contains(#"loading=true retrying=true errors=["Query \"t\" failed: boom"] value=0"#), "the retry: \(RV.query)")
        XCTAssertEqual(RV.query.last, "loading=false retrying=false errors=[] value=2")
        // Nothing failed: retry does nothing (react-lang's retry calls `invalidate([])` here, which
        // refetches every query; Kotlin returns early too).
        RV.retry?()
        settle(0.4)
        XCTAssertEqual(RV.query.last, "loading=false retrying=false errors=[] value=2")
        _ = w
    }
}

/// The app's own bar over the message, as react-lang's `<Renderer>` children write it with
/// `useRendererQuery()`: shown while a query has failed, with a Retry button.
struct RetryBar: View {
    let query: OpenUIQueryState
    var body: some View {
        let _ = RV.retry = query.retry
        if !query.errors.isEmpty {
            HStack {
                Text(query.isRetrying ? "Retrying" : "Failed")
                Button("Retry") { query.retry() }.disabled(query.isLoading)
            }
        }
    }
}

extension RenderValueTests {
    /// Draws `view` and waits until `drawn` holds.
    func hostSlots<V: View>(_ view: V, until drawn: () -> Bool) -> NSWindow {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.appearance = NSAppearance(named: .aqua)
        window.contentView = NSHostingView(rootView: view
            .frame(width: 358, height: 600, alignment: .topLeading).background(Color.white).environment(\.colorScheme, .light))
        window.orderFront(nil)
        settle(until: drawn)
        return window
    }

    /// A tool that fails once, then answers 2, under a query whose default is 0.
    func failingOnce() -> OpenUISession {
        let calls = Counter()
        let session = OpenUISession(library: Self.library, toolProvider: OpenUITools(["t": { _ in
            let n = await calls.next()
            try await Task.sleep(for: .milliseconds(100))
            if n == 1 { throw Boom() }
            return .number(Double(n))
        }]))
        session.update(source: "root = Screen([b])\nq = Query(\"t\", {}, 0)\nb = ValueBox([Tag(\"Kept\"), q])\n", isStreaming: false)
        return session
    }

    /// `OpenUIView { scope in ... }` is react-lang `<Renderer><Bar/><Renderer.Content/></Renderer>`
    /// (the same scenario in react-lang under jsdom): while the query has failed the bar shows
    /// and the content is hidden but kept; retrying shows "Retrying"; the answer hides the bar and
    /// shows the content with the new value. The Tag is mounted once throughout.
    func testAppSlotsRetryBarOverContent() throws {
        let observer = RVObserver()
        let session = failingOnce()
        let w = hostSlots(OpenUIView(session: session) { scope in
            RetryBar(query: scope.query)
            scope.content
        }.openUIRenderObserver(observer), until: { session.query.errors.count == 1 && RV.retry != nil })
        XCTAssertEqual(session.query.errors.count, 1)
        let failed = try visibleText(w)
        XCTAssertEqual(failed, ["Failed", "Retry"], "the bar, the content hidden")
        RV.retry?()
        settle(until: { session.query.isRetrying })
        XCTAssertTrue(session.query.isRetrying)
        let retrying = try visibleText(w)
        XCTAssertEqual(retrying, ["Retrying", "Retry"], "still hidden while retrying")
        settle(until: { session.query.errors.isEmpty && !session.query.isLoading && !session.query.isRetrying })
        XCTAssertTrue(session.query.errors.isEmpty)
        let back = try visibleText(w)
        XCTAssertEqual(back, ["Kept", "2"], "the bar gone, the content back with the answer")
        XCTAssertEqual(observer.mounts["Tag"], 1, "kept, not remounted: \(observer.mounts)")
        _ = w
    }

    /// Without a `content` closure the view is react-lang's `Renderer` without children
    /// (`Renderer.DefaultContent`): a failed query shows its default, no bar.
    func testDefaultContentShowsTheDefaultsOnFailure() throws {
        let observer = RVObserver()
        let session = failingOnce()
        let w = hostSlots(OpenUIView(session: session).openUIRenderObserver(observer), until: { session.query.errors.count == 1 })
        XCTAssertEqual(session.query.errors.count, 1)
        let text = try visibleText(w)
        XCTAssertEqual(text, ["Kept", "0"])
        XCTAssertEqual(observer.mounts["Tag"], 1, "\(observer.mounts)")
        _ = w
    }
}

actor Counter {
    private var n = 0
    func next() -> Int { n += 1; return n }
}
#endif

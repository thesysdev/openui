// A nested array in a children prop (`[list]` where `list` is an `@Each` or a list of components)
// draws its items in place, as react-lang's renderDeep does, in typed and untyped children.
#if os(macOS)
import AppKit
@_spi(OpenUIApp) @testable import OpenUI
@testable import OpenUIApp
import SwiftUI
import XCTest

@MainActor enum NC {
    static var drawn: [String] = []
}

/// A flight.
@OpenUIName("FlightCard")
@OpenUIComponent
struct NCFlightCard: View {
    var from: String
    var to: String
    var price: Double?
    var body: some View {
        let _ = NC.drawn.append("\(from)-\(to)")
        Text("\(from) → \(to)")
    }
}

/// A screen of flight cards (the README's quick start).
@OpenUIName("Screen")
@OpenUIComponent
struct NCScreen: View {
    var title: String
    var children: [NCFlightCard]
    var body: some View {
        let _ = NC.drawn.append("Screen \(children.count)")
        VStack { Text(title); ForEach(children.indices, id: \.self) { children[$0] } }
    }
}

/// A screen of any components.
@OpenUIName("Stack")
@OpenUIComponent
struct NCStack: View {
    var children: OpenUIChildren
    var body: some View { VStack { children } }
}

/// A screen of children entries.
@OpenUIName("Entries")
@OpenUIComponent
struct NCEntries: View {
    var children: [OpenUIEntry]
    var body: some View {
        let _ = NC.drawn.append("Entries \(children.count)")
        VStack { ForEach(children.indices, id: \.self) { children[$0] } }
    }
}

@MainActor
final class NestedChildrenTests: XCTestCase {
    static let library = OpenUILibrary(root: NCScreen.self, components: [NCScreen.self, NCFlightCard.self, NCStack.self, NCEntries.self])
    nonisolated static let flights = OpenUIValue.list([
        .record([("from", .string("DEL")), ("to", .string("GOI")), ("price", .number(6120))]),
        .record([("from", .string("BOM")), ("to", .string("BLR")), ("price", .number(4200))]),
    ])

    func host(_ session: OpenUISession) -> NSWindow {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).frame(width: 358))
        window.orderFront(nil)
        return window
    }

    func source(_ root: String) -> String {
        """
        q = Query("find_flights", {}, [])
        list = @Each(q, "f", FlightCard(f.from, f.to, f.price))
        \(root)
        """
    }

    func session(_ root: String, streaming: Bool = false, errors: (@MainActor ([OpenUIError]) -> Void)? = nil) -> OpenUISession {
        let tools = OpenUITools(["find_flights": { _ in Self.flights }])
        let session = OpenUISession(library: Self.library, toolProvider: tools, onError: { errors?($0) })
        session.update(source: source(root), isStreaming: streaming)
        return session
    }

    func testAnEachInsideATypedChildrenListDrawsItsCards() {
        NC.drawn = []
        var errors: [OpenUIError] = []
        let s = session("root = Screen(\"Flights\", [list])", errors: { errors = $0 })
        let w = host(s)
        settle(until: { NC.drawn.contains("Screen 2") && NC.drawn.contains("BOM-BLR") })
        XCTAssertTrue(NC.drawn.contains("Screen 2"), "\(NC.drawn)")
        XCTAssertTrue(NC.drawn.contains("DEL-GOI") && NC.drawn.contains("BOM-BLR"), "\(NC.drawn)")
        XCTAssertEqual(errors, [])
        _ = w
    }

    func testTheEachWithoutBracketsDrawsTheSame() {
        NC.drawn = []
        let w = host(session("root = Screen(\"Flights\", list)"))
        settle(until: { NC.drawn.contains("Screen 2") })
        XCTAssertTrue(NC.drawn.contains("Screen 2"), "\(NC.drawn)")
        _ = w
    }

    /// A literal nested array is a type mismatch (lang-core validation drops it and reports it);
    /// what reaches the view nested is an evaluated list, as an `@Each`.
    func testNestedListsNextToACardKeepTheirOrder() {
        NC.drawn = []
        let w = host(session("""
            back = @Each(q, "g", FlightCard(g.to, g.from))
            root = Screen("Flights", [FlightCard("AAA", "BBB"), list, back])
            """))
        settle(until: { NC.drawn.contains("Screen 5") && NC.drawn.contains("BLR-BOM") })
        XCTAssertTrue(NC.drawn.contains("Screen 5"), "\(NC.drawn)")
        let cards = NC.drawn.filter { !$0.hasPrefix("Screen") }
        XCTAssertEqual(Array(cards.suffix(5)), ["AAA-BBB", "DEL-GOI", "BOM-BLR", "GOI-DEL", "BLR-BOM"])
        _ = w
    }

    func testANestedListDrawsWhileStreamingAndOnceTheQueryResolves() {
        NC.drawn = []
        let root = "root = Screen(\"Flights\", [FlightCard(\"AAA\", \"BBB\"), list])"
        let s = session(root, streaming: true)
        let w = host(s)
        settle(until: { NC.drawn.contains("AAA-BBB") })
        XCTAssertTrue(NC.drawn.contains("Screen 1"), "\(NC.drawn)")
        s.update(source: source(root), isStreaming: false)
        settle(until: { NC.drawn.contains("Screen 3") })
        XCTAssertTrue(NC.drawn.contains("Screen 3"), "\(NC.drawn)")
        _ = w
    }

    func testANestedListInUntypedChildrenDrawsItsItems() {
        NC.drawn = []
        let w = host(session("root = Stack([list, FlightCard(\"CCC\", \"DDD\")])"))
        settle(until: { NC.drawn.contains("BOM-BLR") && NC.drawn.contains("CCC-DDD") })
        XCTAssertTrue(NC.drawn.contains("DEL-GOI") && NC.drawn.contains("BOM-BLR") && NC.drawn.contains("CCC-DDD"), "\(NC.drawn)")
        _ = w
    }

    func testANestedListInAnEntryListIsItsItems() {
        NC.drawn = []
        let w = host(session("root = Entries([\"x\", list])"))
        settle(until: { NC.drawn.contains("Entries 3") && NC.drawn.contains("BOM-BLR") })
        XCTAssertTrue(NC.drawn.contains("Entries 3"), "\(NC.drawn)")
        _ = w
    }
}
#endif

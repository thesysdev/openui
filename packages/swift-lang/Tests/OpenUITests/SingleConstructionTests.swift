// The value OpenUI makes for an element, a press or a tool call is built once, by the memberwise
// initializer with the values read: a property's initial value with a side effect (here a counter)
// runs once per value made, and every value made is the one used (never a throwaway built with
// placeholder values).
#if os(macOS)
import AppKit
@_spi(OpenUIApp) @testable import OpenUI
@testable import OpenUIApp
import SwiftUI
import XCTest

enum SC {
    /// Each construction of a probe takes the next stamp.
    nonisolated(unsafe) static var constructed: [Int] = []
    /// What each drawn probe showed: its stamp, title and note.
    nonisolated(unsafe) static var drawn: [String] = []

    static func construct() -> Int {
        constructed.append(constructed.count + 1)
        return constructed.count
    }
}

/// A probe with a side effect in its construction.
@OpenUIName("Probe")
@OpenUIComponent
struct SCProbe: View {
    var title: String
    @OpenUIBinding var note: String?
    let stamp = SC.construct()
    let spacing = 8.0
    var body: some View {
        let _ = SC.drawn.append("\(stamp) \(title) \(note ?? "-") \(spacing)")
        Text(title)
    }
}

/// An inline object with a side effect in its construction.
@OpenUIModel(.inline)
struct SCSize {
    var width: Double
    let stamp = SC.construct()
}

/// An action with a side effect in its construction.
@OpenUIName("Copy")
@OpenUIAction
struct SCCopy {
    var text: String
    let stamp = SC.construct()
}

/// A tool with a side effect in its construction.
@OpenUITool
struct SCSearch {
    var query: String
    let stamp = SC.construct()
}

/// The screen.
@OpenUIName("Stack")
@OpenUIComponent
struct SCStack: View {
    var children: OpenUIChildren
    var body: some View { VStack { children } }
}

@MainActor
final class SingleConstructionTests: XCTestCase {
    static let library = OpenUILibrary(root: SCStack.self, components: [SCStack.self, SCProbe.self])

    override func setUp() {
        SC.constructed = []
        SC.drawn = []
    }

    /// Every probe constructed while drawing is a probe drawn, with the element's values: none is
    /// built and thrown away.
    func testAComponentIsConstructedOncePerValueWithItsValues() {
        let session = OpenUISession(library: Self.library)
        session.update(source: "$n = \"hi\"\nroot = Stack([Probe(\"Go\", $n)])", isStreaming: false)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).frame(width: 358))
        window.orderFront(nil)
        settle(until: { !SC.drawn.isEmpty })
        XCTAssertFalse(SC.constructed.isEmpty)
        let drawnStamps = Set(SC.drawn.compactMap { $0.split(separator: " ").first.flatMap { Int($0) } })
        XCTAssertEqual(Set(SC.constructed), drawnStamps, "every construction is drawn: \(SC.constructed) \(SC.drawn)")
        for line in SC.drawn {
            XCTAssertTrue(line.hasSuffix(" Go hi 8.0"), line)
        }
        _ = window
    }

    /// The factories construct the value once, from the values read.
    func testTheFactoriesConstructOnce() {
        let copy = SCCopy.openUIMake(.object(["text": .string("hello")]))
        XCTAssertEqual(copy?.text, "hello")
        XCTAssertEqual(SC.constructed.count, 1)

        let search = SCSearch.openUIMake(.object(["query": .string("flights")]))
        XCTAssertEqual(search?.query, "flights")
        XCTAssertEqual(SC.constructed.count, 2)

        let size = SCSize._openUIMake(.object(["width": .number(3)]))
        XCTAssertEqual(size?.width, 3)
        XCTAssertEqual(SC.constructed.count, 3)

        XCTAssertNil(SCCopy.openUIMake(.object([:])), "a missing required param")
        XCTAssertNil(SCSize._openUIMake(.string("x")), "not an object")
        XCTAssertEqual(SC.constructed.count, 3, "nothing is constructed when the values do not fit")
    }
}
#endif

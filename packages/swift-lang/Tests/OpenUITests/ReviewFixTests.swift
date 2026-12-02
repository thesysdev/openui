// Regression tests for the PR #5 review (A1-A9): each reproduces the reviewed failure through the
// session or a hosted view, against react-lang's behaviour.
#if os(macOS)
import AppKit
@testable import OpenUI
import SwiftUI
import XCTest

@MainActor enum RF {
    static var appears: [String: Int] = [:]
    static var disappears: [String: Int] = [:]
    static func reset() { appears = [:]; disappears = [:] }
}

/// The screen.
@OpenUIName("Stack")
@OpenUIComponent
struct RFStack: View {
    var children: OpenUIChildren
    var body: some View { VStack { children } }
}

/// A line of text.
@OpenUIName("Text")
@OpenUIComponent
struct RFText: View {
    var text: String
    var body: some View { Text(text) }
}

/// A view that counts its mounts.
@OpenUIName("Input")
@OpenUIComponent
struct RFInput: View {
    var name: String
    var body: some View {
        Text(name)
            .onAppear { RF.appears[name, default: 0] += 1 }
            .onDisappear { RF.disappears[name, default: 0] += 1 }
    }
}

@MainActor
final class ReviewFixTests: XCTestCase {
    static let library = OpenUILibrary(root: RFStack.self, components: [RFStack.self, RFText.self, RFInput.self])

    override func setUp() { MainActor.assumeIsolated { RF.reset() } }

    func settle(_ s: Double = 0.2) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }

    func host(_ session: OpenUISession) -> NSWindow {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).frame(width: 358))
        window.orderFront(nil)
        settle()
        return window
    }

    /// The node id of the root's first child of `type`.
    func child(_ session: OpenUISession, _ type: String) -> Int? {
        session.root?.children.values.first(where: { $0.typeName == type })?.id
    }

    // MARK: A1

    /// react-lang keys every array item by its position (`Fragment key={i}`, nested for nested
    /// arrays): a sibling after a conditional or an `@Each` keeps its instance when that changes.
    func testLaterSiblingKeepsItsNodeWhenAnEarlierEntryChanges() {
        let session = OpenUISession(library: Self.library)
        session.update(source: "$show = false\nroot = Stack([$show ? Text(\"hi\") : null, Input(\"n\")])", isStreaming: false)
        let w = host(session)
        let before = child(session, "Input")
        XCTAssertNotNil(before)
        session.transaction { session.writeState("$show", .bool(true)) }
        settle()
        XCTAssertNotNil(child(session, "Text"))
        XCTAssertTrue(child(session, "Input") == before, "the input keeps its node")
        XCTAssertEqual(RF.appears["n"], 1)
        XCTAssertEqual(RF.disappears["n", default: 0], 0)

        let each = OpenUISession(library: Self.library)
        each.update(source: "$items = [\"a\"]\nroot = Stack([@Each($items, \"it\", Text(it)), Input(\"m\")])", isStreaming: false)
        let w2 = host(each)
        let input = child(each, "Input")
        XCTAssertNotNil(input)
        each.transaction { each.writeState("$items", .array([.string("a"), .string("b")])) }
        settle()
        XCTAssertEqual(each.root?.children.values.filter { $0.typeName == "Text" }.count, 2)
        XCTAssertTrue(child(each, "Input") == input, "the input keeps its node when the list grows")
        XCTAssertEqual(RF.appears["m"], 1)
        _ = (w, w2)
    }
}
#endif

// Constants, lazy, computed and static members next to props: not props, and the generated
// factories compile with them (a `let` with a value may be set only once).
#if os(macOS)
import AppKit
@_spi(OpenUIApp) @testable import OpenUI
@testable import OpenUIApp
import SwiftUI
import XCTest

@MainActor enum CM {
    static var drawn: [String] = []
}

/// A banner with constants of every kind.
@OpenUIName("Banner")
@OpenUIComponent
struct CMBanner: View {
    var title: String
    @OpenUIBinding var note: String?
    let spacing = 8.0
    let gap: Double = 4
    private let padding = 2.0
    lazy var cache: [String] = []
    static let corner = 6.0
    var label: String { title.uppercased() }
    var body: some View {
        let _ = CM.drawn.append("\(label) \(spacing) \(gap) \(padding) \(Self.corner) \(note ?? "-")")
        Text(title)
    }
}

/// An inline object with a constant.
@OpenUIModel(.inline)
struct CMSize {
    var width: Double
    let unit = "pt"
}

/// A view that shows a size.
@OpenUIName("Box")
@OpenUIComponent
struct CMBox: View {
    var size: CMSize
    var body: some View {
        let _ = CM.drawn.append("box \(size.width)\(size.unit)")
        Text("box")
    }
}

/// A function with a constant.
@OpenUIName("Twice")
@OpenUIFunction
struct CMTwice {
    var x: Double
    let factor = 2.0
    nonisolated func callAsFunction() -> Double { x * factor }
}

/// The screen.
@OpenUIName("Stack")
@OpenUIComponent
struct CMStack: View {
    var children: OpenUIChildren
    var body: some View { VStack { children } }
}

@MainActor
final class ConstantMembersTests: XCTestCase {
    static let library = OpenUILibrary(root: CMStack.self, components: [CMStack.self, CMBanner.self, CMBox.self],
                                       functions: [CMTwice.self])

    func testConstantsAreNotProps() {
        XCTAssertEqual(Self.library.component(named: "Banner")?.props, ["title", "note"])
        XCTAssertEqual(Self.library.component(named: "Box")?.props, ["size"])
    }

    func testAComponentWithConstantsDraws() {
        CM.drawn = []
        let session = OpenUISession(library: Self.library)
        session.update(source: "$n = \"hi\"\nroot = Stack([Banner(\"Go\", $n), Box({width: @Twice(3)})])", isStreaming: false)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).frame(width: 358))
        window.orderFront(nil)
        settle(until: { CM.drawn.contains("GO 8.0 4.0 2.0 6.0 hi") && CM.drawn.contains("box 6.0pt") })
        XCTAssertTrue(CM.drawn.contains("GO 8.0 4.0 2.0 6.0 hi"), "\(CM.drawn)")
        XCTAssertTrue(CM.drawn.contains("box 6.0pt"), "\(CM.drawn)")
        _ = window
    }
}
#endif

// Consecutive snapshots drawn in one place keep their views, as a widget's timeline entries do:
// each snapshot is a new tree, and SwiftUI animates a change (a counter's numeric text) only
// between views it matches.
#if os(macOS)
import AppKit
@testable import OpenUI
import SwiftUI
import XCTest

@MainActor enum SI {
    static var appeared = 0
    static var drawn: [String] = []
    static var appearedTexts: [String] = []
}

@OpenUIName("Stack")
@OpenUIComponent
struct SIStack: View {
    var children: OpenUIValue
    var body: some View {
        VStack { OpenUIRender(children) }
            .onAppear { SI.appeared += 1 }
    }
}

@OpenUIName("Value")
@OpenUIComponent
struct SIValue: View {
    var text: String
    var body: some View {
        let _ = SI.drawn.append(text)
        Text(text).onAppear { SI.appeared += 1; SI.appearedTexts.append(text) }
    }
}

@MainActor
final class SnapshotIdentityTests: XCTestCase {
    static let library = OpenUILibrary(root: SIStack.self, components: [SIStack.self, SIValue.self])

    final class Model: ObservableObject {
        @Published var snapshot: OpenUISnapshot
        init(_ snapshot: OpenUISnapshot) { self.snapshot = snapshot }
    }

    struct Host: View {
        @ObservedObject var model: Model
        var body: some View { OpenUISnapshotView(model.snapshot) }
    }

    func snapshot(_ count: Int) -> OpenUISnapshot {
        OpenUISnapshot(library: Self.library, source: "$count = 0\nroot = Stack([Value(\"\" + $count)])",
                       state: try! OpenUIState(json: "{\"$count\":\(count)}"))
    }

    func host(_ model: Model) -> NSWindow {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 200, height: 100), styleMask: [.borderless],
                              backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.contentView = NSHostingView(rootView: Host(model: model))
        window.orderFront(nil)
        return window
    }

    func testAnEarlierSiblingChangingShapeKeepsTheViewsAfterIt() {
        func snapshot(_ now: Bool, _ count: Int) -> OpenUISnapshot {
            OpenUISnapshot(library: Self.library, source: """
                $now = false
                $count = 0
                root = Stack([$now ? Value("now") : Stack([Value("a"), Value("b")]), Value("c" + $count)])
                """, state: try! OpenUIState(json: "{\"$now\":\(now),\"$count\":\(count)}"))
        }
        SI.appearedTexts = []
        SI.drawn = []
        let model = Model(snapshot(false, 1))
        let window = host(model)
        settle(until: { SI.appearedTexts.contains("c1") })
        model.snapshot = snapshot(true, 2)
        settle(until: { SI.drawn.last == "c2" })
        settle(until: { false }, timeout: 0.3)
        XCTAssertTrue(SI.appearedTexts.contains("now"))
        XCTAssertFalse(SI.appearedTexts.contains("c2"), "the later sibling was replaced, so its change cannot animate")
        window.close()
    }

    func testANewSnapshotKeepsTheViewsOfTheLastOne() {
        SI.appeared = 0
        SI.drawn = []
        let model = Model(snapshot(1))
        let window = host(model)
        settle(until: { SI.drawn.last == "1" && SI.appeared == 2 })
        XCTAssertEqual(SI.appeared, 2)
        model.snapshot = snapshot(2)
        settle(until: { SI.drawn.last == "2" })
        settle(until: { false }, timeout: 0.3)
        XCTAssertEqual(SI.drawn.last, "2")
        XCTAssertEqual(SI.appeared, 2, "a view was replaced, so its change cannot animate")
        window.close()
    }
}
#endif

// An `any` field (`OpenUIEntry`/`OpenUIValue`) inside an inline object in a list
// (`tabs: [{title, child}]`): the component in it gets a node (keyed `tabs[0].child`) and
// draws where the parent draws it, instead of the item being silently dropped (#1883).
#if os(macOS)
import AppKit
@testable import OpenUI
import SwiftUI
import XCTest

@MainActor enum LIAC {
    static var lines: [String] = []
}

/// One tab, as an inline object carrying any child.
@OpenUIModel(.inline)
struct LIACTabItem {
    var title: String
    var child: OpenUIEntry
}

/// Tabs over inline items.
@OpenUIName("Tabs")
@OpenUIComponent
struct LIACTabs: View {
    var tabs: [LIACTabItem]
    var body: some View {
        let _ = LIAC.lines.append("Tabs \(tabs.count)")
        VStack { ForEach(tabs.indices, id: \.self) { tabs[$0].child } }
    }
}

/// One tab.
@OpenUIName("Tab")
@OpenUIComponent
struct LIACTab: View {
    var tab: LIACTabItem
    var body: some View {
        let _ = LIAC.lines.append("Tab \(tab.title)")
        tab.child
    }
}

/// One tab, as an inline object carrying any value.
@OpenUIModel(.inline)
struct LIACValueItem {
    var title: String
    var child: OpenUIValue
}

/// Tabs over inline items, drawn as values.
@OpenUIName("ValueTabs")
@OpenUIComponent
struct LIACValueTabs: View {
    var tabs: [LIACValueItem]
    var body: some View {
        let _ = LIAC.lines.append("ValueTabs \(tabs.count)")
        VStack { ForEach(tabs.indices, id: \.self) { OpenUIRender(tabs[$0].child) } }
    }
}

/// A text.
@OpenUIName("T")
@OpenUIComponent
struct LIACT: View {
    var text: String
    var body: some View {
        let _ = LIAC.lines.append("T \(text)")
        Text(text)
    }
}

/// One link item, as an inline object carrying any child.
@OpenUIModel(.inline)
struct LIACLinkItem {
    var label: String
    var target: OpenUIEntry
}

/// One media item, as an inline object carrying any child.
@OpenUIModel(.inline)
struct LIACMediaItem {
    var caption: String
    var media: OpenUIEntry
}

/// A tab item: a link or a media item (a union of inline objects).
@OpenUIModel
enum LIACPanelItem {
    case link(LIACLinkItem)
    case media(LIACMediaItem)
}

/// Tabs over union items.
@OpenUIName("UnionTabs")
@OpenUIComponent
struct LIACUnionTabs: View {
    var tabs: [LIACPanelItem]
    var body: some View {
        let _ = LIAC.lines.append("UnionTabs \(tabs.count)")
        VStack { ForEach(tabs.indices, id: \.self) { entry(tabs[$0]) } }
    }

    func entry(_ item: LIACPanelItem) -> OpenUIEntry {
        switch item {
        case .link(let link): return link.target
        case .media(let media): return media.media
        }
    }
}

@MainActor
final class ListItemAnyFieldTests: XCTestCase {
    static let library = OpenUILibrary(root: Screen.self,
                                       components: [Screen.self, LIACTabs.self, LIACTab.self, LIACValueTabs.self, LIACUnionTabs.self, LIACT.self])

    override func setUp() { MainActor.assumeIsolated { LIAC.lines = [] } }

    func host(_ session: OpenUISession) -> NSWindow {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).frame(width: 358))
        window.orderFront(nil)
        return window
    }

    @discardableResult
    func render(_ source: String, onError: @escaping @MainActor ([OpenUIError]) -> Void = { _ in },
                until drawn: () -> Bool) -> NSWindow {
        let session = OpenUISession(library: Self.library, onError: onError)
        session.update(source: source, isStreaming: false)
        let window = host(session)
        settle(until: drawn)
        return window
    }

    /// The issue's case: a component in an `OpenUIEntry` field of a list item is kept and draws;
    /// a scalar in the same field is kept as itself.
    func testAComponentInAnAnyFieldOfAListItemIsKeptAndDraws() throws {
        var errors: [OpenUIError] = []
        let w = render("""
            root = Screen([tabs])
            tabs = Tabs([{title: "A", child: t}, {title: "B", child: "plain"}])
            t = T("hi")
            """, onError: { errors = $0 }, until: { LIAC.lines.contains("Tabs 2") && LIAC.lines.contains("T hi") })
        XCTAssertTrue(LIAC.lines.contains("Tabs 2"), "\(LIAC.lines)")
        XCTAssertTrue(LIAC.lines.contains("T hi"), "the list item's child draws: \(LIAC.lines)")
        XCTAssertEqual(errors, [])
        let text = try renderedText(w)
        XCTAssertTrue(text.contains("hi") && text.contains("plain"), "\(text)")
        _ = w
    }

    /// The same `any` part as an `OpenUIValue`, drawn with `OpenUIRender`.
    func testOpenUIRenderDrawsAnAnyValueFieldOfAListItem() {
        let w = render("""
            root = Screen([tabs])
            tabs = ValueTabs([{title: "A", child: t}])
            t = T("again")
            """, until: { LIAC.lines.contains("ValueTabs 1") && LIAC.lines.contains("T again") })
        XCTAssertTrue(LIAC.lines.contains("ValueTabs 1"), "\(LIAC.lines)")
        XCTAssertTrue(LIAC.lines.contains("T again"), "the list item's child draws: \(LIAC.lines)")
        _ = w
    }

    /// An `any` field of a single inline object (not in a list) draws the same way.
    func testAComponentInAnAnyFieldOfASingleInlineObjectDraws() {
        let w = render("""
            root = Screen([tab])
            tab = Tab({title: "A", child: t})
            t = T("solo")
            """, until: { LIAC.lines.contains("Tab A") && LIAC.lines.contains("T solo") })
        XCTAssertTrue(LIAC.lines.contains("Tab A"), "\(LIAC.lines)")
        XCTAssertTrue(LIAC.lines.contains("T solo"), "the object's child draws: \(LIAC.lines)")
        _ = w
    }

    /// An `any` field in a union of inline objects: the item decodes as the case whose required
    /// fields it holds, and that case's component draws (not the first object case's fields).
    func testAComponentInAnAnyFieldOfAUnionItemDraws() throws {
        let w = render("""
            root = Screen([tabs])
            tabs = UnionTabs([{label: "A", target: t1}, {caption: "B", media: t2}])
            t1 = T("first")
            t2 = T("second")
            """, until: { LIAC.lines.contains("UnionTabs 2") && LIAC.lines.contains("T first") && LIAC.lines.contains("T second") })
        XCTAssertTrue(LIAC.lines.contains("UnionTabs 2"), "\(LIAC.lines)")
        XCTAssertTrue(LIAC.lines.contains("T first") && LIAC.lines.contains("T second"), "both union items' children draw: \(LIAC.lines)")
        let text = try renderedText(w)
        XCTAssertTrue(text.contains("first") && text.contains("second"), "\(text)")
        _ = w
    }
}
#endif

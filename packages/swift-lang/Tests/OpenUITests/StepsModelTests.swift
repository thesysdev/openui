// A data model with a `steps` list decodes like any other (react-lang hands the view the whole object):
// only a plan's own shape, `{steps: [...]}`, is an action.
#if os(macOS)
import AppKit
@testable import OpenUI
import SwiftUI
import XCTest

@MainActor enum SM {
    static var flows: [SMFlow]?
    static var raw: String?
}

/// A step of a flow.
@OpenUIModel(.inline)
struct SMStep {
    var id: String
    var text: String
}

/// A flow: data that holds a list named `steps`.
@OpenUIModel(.inline)
struct SMFlow {
    var id: String
    var label: String
    var steps: [SMStep]
}

/// Flows, and any value.
@OpenUIName("Flows")
@OpenUIComponent
struct SMFlows: View {
    var flows: [SMFlow]
    var raw: OpenUIValue?
    var body: some View {
        let _ = SM.flows = flows
        let _ = SM.raw = raw?.jsonString
        Text("flows")
    }
}

@MainActor
final class StepsModelTests: XCTestCase {
    static let library = OpenUILibrary(root: SMFlows.self, components: [SMFlows.self])

    func host(_ session: OpenUISession) -> NSWindow {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).frame(width: 358))
        window.orderFront(nil)
        return window
    }

    func testAModelWithAStepsListDecodes() {
        SM.flows = nil
        SM.raw = nil
        var errors: [OpenUIError] = []
        let session = OpenUISession(library: Self.library, onError: { errors = $0 })
        session.update(source: """
            root = Flows([{id: "a", label: "A", steps: [{id: "x", text: "y"}]}], {id: "d", steps: [1]})
            """, isStreaming: false)
        let w = host(session)
        settle(until: { SM.flows != nil })
        XCTAssertEqual(SM.flows?.map(\.id), ["a"])
        XCTAssertEqual(SM.flows?.first?.label, "A")
        XCTAssertEqual(SM.flows?.first?.steps.map(\.text), ["y"])
        XCTAssertEqual(SM.raw, #"{"id":"d","steps":[1]}"#)
        XCTAssertEqual(errors, [])
        _ = w
    }
}
#endif

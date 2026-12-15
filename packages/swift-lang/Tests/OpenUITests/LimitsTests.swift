// Native limits through the session (security review #13 and #15): the polling cap, and tool
// errors that never echo a call's arguments in our own text.
#if os(macOS)
import AppKit
@_spi(OpenUIApp) @testable import OpenUI
@testable import OpenUIApp
import SwiftUI
import XCTest

@MainActor final class ToolCalls { var count = 0 }

final class LimitsTests: ParityCase {
    func testPollingQueriesAreCapped() {
        let calls = ToolCalls()
        var errors: [OpenUIError] = []
        let tools = OpenUITools(["t": { _ in await MainActor.run { calls.count += 1 }; return .number(1) }])
        let session = OpenUISession(library: OnErrorParityTests.library, toolProvider: tools, onError: { errors = $0 })
        let queries = (1...30).map { "q\($0) = Query(\"t\", {n: \($0)}, 0, 1)" }.joined(separator: "\n")
        session.update(source: "root = Card([Title(\"x\")])\n\(queries)", isStreaming: false)
        let w = host(session, until: { calls.count == 30 })
        XCTAssertEqual(calls.count, 30)
        calls.count = 0
        settle(1.2)
        XCTAssertEqual(calls.count, 20, "only the first 20 queries poll")
        let limits = errors.filter { $0.code == .sizeLimit }
        XCTAssertEqual(limits.count, 1, "\(errors)")
        XCTAssertEqual(limits.first?.statementId, "q21")
        _ = w
    }

    /// Off screen (`setPollingPaused(true)`) a polling query stops fetching; shown again it polls.
    /// A provider that goes to nil and back starts a new query manager, which stays paused.
    func testPollingPausesAndResumes() {
        let calls = ToolCalls()
        let tools = OpenUITools(["t": { _ in await MainActor.run { calls.count += 1 }; return .number(1) }])
        let session = OpenUISession(library: OnErrorParityTests.library, toolProvider: tools)
        session.update(source: "root = Card([Title(\"x\")])\nq = Query(\"t\", {}, 0, 1)", isStreaming: false)
        let w = host(session)
        settle(until: { calls.count >= 2 })
        XCTAssertGreaterThanOrEqual(calls.count, 2, "the first fetch and a poll")

        session.setPollingPaused(true)
        settle(0.1)
        calls.count = 0
        settle(1.5)
        XCTAssertEqual(calls.count, 0, "paused: no poll")

        session.toolProvider = nil
        session.toolProvider = tools
        settle(until: { calls.count >= 1 })
        XCTAssertEqual(calls.count, 1, "the new provider fetches once")
        calls.count = 0
        settle(1.5)
        XCTAssertEqual(calls.count, 0, "still paused after the provider came back")

        session.setPollingPaused(false)
        settle(until: { calls.count >= 1 })
        XCTAssertGreaterThanOrEqual(calls.count, 1, "shown again: it polls")
        _ = w
    }

    func testTypedToolArgumentMismatchDoesNotEchoTheArguments() {
        var errors: [OpenUIError] = []
        let name = GetURLPreview.openUITool.name
        let view = OpenUIView("q = Query(\"\(name)\", {url: 5, token: \"secret-token\"}, \"d\")\nroot = Card([Title(\"x\")])", isStreaming: false)
            .openUILibrary(OnErrorParityTests.library)
            .openUITool(GetURLPreview.self) { _ in "never" }
            .onOpenUIError { errors = $0 }
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: view)
        window.orderFront(nil)
        settle(until: { errors.contains { $0.code == .toolError } })
        let toolErrors = errors.filter { $0.code == .toolError }
        XCTAssertEqual(toolErrors.count, 1, "\(errors)")
        let message = toolErrors.first?.message ?? ""
        XCTAssertTrue(message.hasPrefix("Query \"\(name)\" failed: "), message)
        XCTAssertFalse(message.contains("secret-token"), message)
        _ = window
    }
}
#endif

// The app and shared library spec tests compile in different modules.
@OpenUITool(returns: String.self)
private struct GetURLPreview { var url: String }

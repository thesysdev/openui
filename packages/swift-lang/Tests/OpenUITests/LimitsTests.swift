// Native limits through the session (security review #13 and #15): the polling cap, and tool
// errors that never echo a call's arguments in our own text.
#if os(macOS)
import AppKit
@testable import OpenUI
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
        let w = host(session)
        settle(0.3)
        XCTAssertEqual(calls.count, 30)
        calls.count = 0
        settle(1.2)
        XCTAssertEqual(calls.count, 20, "only the first 20 queries poll")
        let limits = errors.filter { $0.code == .sizeLimit }
        XCTAssertEqual(limits.count, 1, "\(errors)")
        XCTAssertEqual(limits.first?.statementId, "q21")
        _ = w
    }
}
#endif

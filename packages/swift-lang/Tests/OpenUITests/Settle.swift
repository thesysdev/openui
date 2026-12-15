// Waiting in the view tests: `settle(until:)` runs the main run loop until a condition holds (a hang
// check, not a timing assumption: a slow runner only takes longer). A fixed `settle(seconds)` is
// left only where a test checks that nothing happens, or where nothing can be observed.
import Foundation
@_spi(OpenUIApp) @testable import OpenUI
import XCTest

extension XCTestCase {
    /// Runs the main run loop until `done` holds, for at most `timeout` seconds; the assertion after
    /// it reports a timeout.
    @MainActor func settle(until done: () -> Bool, timeout: Double = 5) {
        let end = Date().addingTimeInterval(timeout)
        while !done() && Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
    }
}

extension OpenUISession {
    /// The names of the fields registered with `form`. A field registers just after it draws, so a
    /// submit waits for this, not for the draw.
    func registeredFields(_ form: OpenUIFormScope?) -> [String] {
        guard let scope = form?.trigger.form else { return [] }
        return forms.fields(in: scope).map(\.name)
    }
}

// A failed tool's message is JavaScript `err.message` (lang-core queryManager): an NSError gives its
// localizedDescription, not its debug dump.
import Foundation
@testable import OpenUI
import Testing

private struct Plain: Error {}
private struct Described: LocalizedError { var errorDescription: String? { "described" } }

@Test func aToolErrorMessageIsTheErrorsDescription() {
    let ns = NSError(domain: "fake", code: 1, userInfo: [NSLocalizedDescriptionKey: "airport ERR is offline"])
    let failure = QueryErrors.failure(ns, of: .query, toolName: "flights", statementId: "q")
    #expect(failure.message == "Query \"flights\" failed: airport ERR is offline")
    #expect(QueryErrors.message(Described()) == "described")
    // A Swift error that is not an NSError keeps its own text, not the bridged generic one.
    #expect(QueryErrors.message(Plain()) == String(describing: Plain()))
}

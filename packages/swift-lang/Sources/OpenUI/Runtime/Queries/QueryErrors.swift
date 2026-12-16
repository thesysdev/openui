// lang-core runtime/queryManager.ts failure messages (executeFetch's catch, fireMutation's catch),
// verbatim. lang-core's `McpToolError` has no native counterpart (README "Differences").
import Foundation

enum QueryErrors {
    /// JavaScript `err.message`, as for a library function's error.
    static func message(_ error: any Error) -> String { langErrorMessage(error) }

    /// A failed query or mutation call (`source` is `.query` or `.mutation`).
    static func failure(_ error: any Error, of source: OpenUIError.Source, toolName: String, statementId: String) -> OpenUIError {
        let kind = source == .query ? "Query" : "Mutation"
        if let missing = error as? OpenUIToolNotFound {
            return OpenUIError(source: source, code: .toolNotFound, message: "\(kind) tool \"\(toolName)\" not found",
                               statementId: statementId, component: kind, toolName: toolName,
                               hint: missing.available.isEmpty ? nil : "Available tools: " + missing.available.joined(separator: ", "))
        }
        return OpenUIError(source: source, code: .toolError, message: "\(kind) \"\(toolName)\" failed: \(message(error))",
                           statementId: statementId, component: kind, toolName: toolName)
    }
}

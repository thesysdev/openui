// lang-core runtime/queryManager.ts failure messages (executeFetch's catch, fireMutation's catch),
// verbatim. lang-core's `McpToolError` has no native counterpart (README "Differences").
import Foundation

enum QueryErrors {
    /// JavaScript `err.message`: a LocalizedError's description, an NSError's `localizedDescription`,
    /// else the error's own text.
    static func message(_ error: any Error) -> String {
        if let e = error as? LocalizedError, let d = e.errorDescription { return d }
        // Only a real NSError: any Swift error bridges to one, with a generic "couldn't be completed" text.
        if type(of: error) is NSError.Type { return (error as NSError).localizedDescription }
        return String(describing: error)
    }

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

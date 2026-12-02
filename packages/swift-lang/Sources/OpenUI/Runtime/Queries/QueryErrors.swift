// lang-core runtime/queryManager.ts failure messages (executeFetch's catch, fireMutation's catch),
// verbatim. lang-core's `McpToolError` has no native counterpart (README "Differences").
import Foundation

enum QueryErrors {
    /// JavaScript `err.message`: a LocalizedError's description, else the error's own text.
    static func message(_ error: any Error) -> String {
        if let e = error as? LocalizedError, let d = e.errorDescription { return d }
        return String(describing: error)
    }

    static func query(_ error: any Error, toolName: String, statementId: String) -> OpenUIError {
        if let missing = error as? OpenUIToolNotFound {
            return OpenUIError(source: .query, code: .toolNotFound, message: "Query tool \"\(toolName)\" not found",
                               statementId: statementId, component: "Query", toolName: toolName,
                               hint: missing.available.isEmpty ? nil : "Available tools: " + missing.available.joined(separator: ", "))
        }
        return OpenUIError(source: .query, code: .toolError, message: "Query \"\(toolName)\" failed: \(message(error))",
                           statementId: statementId, component: "Query", toolName: toolName)
    }

    static func mutation(_ error: any Error, toolName: String, statementId: String) -> OpenUIError {
        if let missing = error as? OpenUIToolNotFound {
            return OpenUIError(source: .mutation, code: .toolNotFound, message: "Mutation tool \"\(toolName)\" not found",
                               statementId: statementId, component: "Mutation", toolName: toolName,
                               hint: missing.available.isEmpty ? nil : "Available tools: " + missing.available.joined(separator: ", "))
        }
        return OpenUIError(source: .mutation, code: .toolError, message: "Mutation \"\(toolName)\" failed: \(message(error))",
                           statementId: statementId, component: "Mutation", toolName: toolName)
    }
}

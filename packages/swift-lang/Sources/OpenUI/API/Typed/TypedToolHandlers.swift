import SwiftUI
import OpenUI

extension View {
    /// Answers one tool: a call of `T`'s name decodes the arguments into `T` and returns what
    /// `run` returns (`T.OpenUIResult`; another type does not compile). Calls run on the main
    /// actor; a throw fails the call (`tool-error`), arguments that do not fit `T` fail it too.
    /// A tool the library declares with no handler is reported through `onOpenUIError`.
    public func openUITool<T: OpenUIToolType>(_ type: T.Type,
                                              _ run: @escaping @MainActor @Sendable (T) async throws -> T.OpenUIResult) -> some View {
        transformEnvironment(\.openUISetupTools) { tools in
            tools.named[T.openUITool.name] = { @MainActor arguments in
                try await run(openUIToolArguments(T.self, arguments)).openUIValue
            }
        }
    }

    /// Answers one tool with no result (`@OpenUITool` without `returns`).
    public func openUITool<T: OpenUIToolType>(_ type: T.Type, _ run: @escaping @MainActor @Sendable (T) async throws -> Void) -> some View
        where T.OpenUIResult == OpenUINoResult {
        openUITool(type) { arguments in
            try await run(arguments)
            return OpenUINoResult()
        }
    }
}

/// The arguments of a call as `T`; throws when they do not fit.
private func openUIToolArguments<T: OpenUIToolType>(_ type: T.Type, _ arguments: OpenUIValue) throws -> T {
    guard let args = T.openUIMake(arguments) else {
        throw OpenUIToolArgumentsError(tool: T.openUITool.name, type: "\(T.self)")
    }
    return args
}

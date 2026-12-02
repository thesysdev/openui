// Typed tools (lang-core `ToolSpec`): a struct whose stored properties are the arguments the model's
// `Query("name", {...})` / `Mutation("name", {...})` passes, declared once with `@OpenUITool`,
// registered with `OpenUILibrary(tools:)` (exported in the spec's `tools`, which the backend gives the
// prompt) and answered with `.openUITool(T.self) { ... }`. The macro expands to the declarations
// below, which can be written by hand.
import SwiftUI

/// Makes a struct a tool the model may call (lang-core `ToolSpec`): its stored properties are the
/// arguments (optional when optional or with an initial value), the `///` comment the description,
/// and its name in snake_case the tool's name (`SearchFlights` → `search_flights`,
/// `GetURLPreview` → `get_url_preview`).
///
/// ```swift
/// /// Search flights between two airports.
/// @OpenUITool(returns: [Flight].self)
/// struct SearchFlights { var from: String; var to: String; var date: String? }
/// ```
///
/// `@OpenUIName("find_flights")` on the struct gives the tool another name.
///
/// - `returns`: the result type, any prop type (`[Flight]`, an `@OpenUIModel` struct, `String`,
///   `OpenUIValue`); leave it out for a tool with no result (`OpenUINoResult`).
@attached(member, names: named(OpenUIResult), named(openUITool), named(openUIMake))
@attached(extension, conformances: OpenUIToolType, names: named(init(openUIParams:)))
public macro OpenUITool(returns: Any.Type = OpenUINoResult.self) =
    #externalMacro(module: "OpenUIMacros", type: "OpenUIToolMacro")

/// A tool declared with `@OpenUITool` (or by hand).
public protocol OpenUIToolType {
    /// What the tool returns (`OpenUINoResult` for none).
    associatedtype OpenUIResult: OpenUIPropValue
    static var openUITool: OpenUIToolDefinition { get }
    /// The tool's arguments from a call (nil when they do not fit).
    init?(openUIParams params: OpenUIValue)
}

/// A tool's declaration: its name, description, arguments in order and result type.
public struct OpenUIToolDefinition: Sendable {
    public let name: String
    public let description: String
    public let params: [OpenUIProp]
    /// nil for a tool with no result.
    public let returns: OpenUIPropType?

    public init<R: OpenUIPropValue>(name: String, description: String = "", params: [OpenUIProp], returns: R.Type) {
        self.name = name; self.description = description; self.params = params
        self.returns = R.self == OpenUINoResult.self ? nil : R.openUIPropType
    }
}

/// The result of a tool that returns nothing (its output schema is `{}`; a call gives null).
public struct OpenUINoResult: OpenUIPropValue, Sendable {
    public init() {}
    public static var openUIPropType: OpenUIPropType { .any }
    public init?(openUIValue: OpenUIValue) {}
    public var openUIValue: OpenUIValue { .null }
}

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
        transformEnvironment(\.openUISetupTools) { tools in
            tools.named[T.openUITool.name] = { @MainActor arguments in
                try await run(openUIToolArguments(T.self, arguments))
                return .null
            }
        }
    }
}

/// The arguments of a call as `T`; throws when they do not fit.
private func openUIToolArguments<T: OpenUIToolType>(_ type: T.Type, _ arguments: OpenUIValue) throws -> T {
    guard let args = T(openUIParams: arguments) else {
        throw OpenUIToolArgumentsError(tool: T.openUITool.name, type: "\(T.self)",
                                       underlying: OpenUIToolArgumentsMismatch(arguments: arguments))
    }
    return args
}

/// The arguments of a call do not fit the tool's type (a required one missing, or of another type).
struct OpenUIToolArgumentsMismatch: Error, CustomStringConvertible {
    let arguments: OpenUIValue
    var description: String { "\(arguments.jsonString) does not fit its arguments" }
}

// lang-core runtime/queryManager.ts `ToolProvider` and runtime/toolProvider.ts (the function-map form
// and ToolNotFoundError).

/// Answers `Query(...)` and `Mutation(...)` tool calls. Called on the main actor's task, awaited;
/// throw to fail the call (`tool-error`), or throw `OpenUIToolNotFound` for an unknown tool
/// (`tool-not-found`). A provider built inline in a view body is fine: the renderer reads the latest
/// one at call time and never refetches because a new value arrived.
public protocol OpenUIToolProvider: Sendable {
    func call(_ name: String, arguments: OpenUIValue) async throws -> OpenUIValue
}

/// The `.openUITool` handlers (main-actor closures): the renderer calls them without leaving the
/// main actor, so a handler runs up to its first suspension inside the fetch that called it, as
/// react-lang calls a tool function synchronously inside its query effect. A provider of
/// `.openUITools` is called through `call` (it may run elsewhere).
@_spi(OpenUIApp) public protocol MainActorToolProvider: OpenUIToolProvider {
    @MainActor func callOnMainActor(_ name: String, arguments: OpenUIValue) async throws -> OpenUIValue
}

extension OpenUIToolProvider {
    /// How the renderer calls a provider.
    @MainActor func callFromMainActor(_ name: String, arguments: OpenUIValue) async throws -> OpenUIValue {
        if let onMain = self as? any MainActorToolProvider { return try await onMain.callOnMainActor(name, arguments: arguments) }
        return try await call(name, arguments: arguments)
    }
}

/// lang-core `ToolNotFoundError`: reported as `tool-not-found`, with the available tools as the hint.
public struct OpenUIToolNotFound: Error, Sendable {
    public let name: String
    public let available: [String]
    public init(name: String, available: [String] = []) { self.name = name; self.available = available }
}

/// The function-map form of a tool provider (react-lang `toolProvider={{name: fn}}`). Tool names are
/// looked up as exact keys: `constructor` or `__proto__` are ordinary names.
public struct OpenUITools: OpenUIToolProvider {
    let tools: [String: @Sendable (OpenUIValue) async throws -> OpenUIValue]

    public init(_ tools: [String: @Sendable (OpenUIValue) async throws -> OpenUIValue]) { self.tools = tools }

    public func call(_ name: String, arguments: OpenUIValue) async throws -> OpenUIValue {
        guard let tool = tools[name] else { throw OpenUIToolNotFound(name: name, available: tools.keys.sorted()) }
        return try await tool(arguments)
    }
}

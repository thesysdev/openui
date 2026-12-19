// Typed tools (lang-core `ToolSpec`): `@OpenUITool` and the declarations it expands to.
import SwiftUI

/// A tool the model may call (lang-core `ToolSpec`): the stored properties are the arguments, the
/// `///` comment the description, the snake_case type name the tool name. `returns`: the result
/// type; leave it out for no result.
@attached(member, names: named(OpenUIResult), named(openUITool), named(openUIMake))
@attached(extension, conformances: OpenUIToolType)
public macro OpenUITool(returns: Any.Type = OpenUINoResult.self) =
    #externalMacro(module: "OpenUIMacros", type: "OpenUIToolMacro")

/// A tool declared with `@OpenUITool` (or by hand).
public protocol OpenUIToolType {
    /// What the tool returns (`OpenUINoResult` for none).
    associatedtype OpenUIResult: OpenUIPropValue
    static var openUITool: OpenUIToolDefinition { get }
    /// The tool's arguments from a call (nil when they do not fit). `@OpenUITool` writes it with
    /// the memberwise initializer.
    static func openUIMake(_ params: OpenUIValue) -> Self?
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
    public static func _openUIMake(_ value: OpenUIValue) -> OpenUINoResult? { OpenUINoResult() }
    public var openUIValue: OpenUIValue { .null }
}

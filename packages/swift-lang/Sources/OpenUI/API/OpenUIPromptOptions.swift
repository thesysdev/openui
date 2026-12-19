// react-lang `PromptOptions` as the spec file carries them: what `openui generate --spec` writes
// next to the library, and what lang-core `generateSystemPrompt({ library, promptOptions })` reads.
import OpenUILang

/// The prompt options a library's spec carries for the backend: the rules, examples and flags the
/// system prompt adds to the library's components (react-lang `PromptOptions`). The tools are not
/// here: the spec lists the library's own.
///
/// ```swift
/// var promptOptions = IntelligentUI.promptOptions
/// promptOptions.additionalRules += ["Show orders with the get_orders tool; never make up orders."]
/// promptOptions.toolExamples += [ordersExample]
/// try OpenUI.checkSpec(AppLibrary.library, promptOptions: promptOptions)
/// ```
public struct OpenUIPromptOptions: Sendable, Equatable {
    /// Replaces the prompt's opening line.
    public var preamble: String?
    /// Rules appended to the prompt's own.
    public var additionalRules: [String]
    /// Example programs.
    public var examples: [String]
    /// Example programs that call tools (`Query`, `Mutation`).
    public var toolExamples: [String]
    /// Teach `$variables`, `@Set` and `@Reset` (lang-core's default: on when tool calls are).
    public var bindings: Bool?
    /// Teach `Query()`, `Mutation()` and `@Run` (lang-core's default: on when the spec has tools).
    public var toolCalls: Bool?
    /// List the built-in functions (lang-core's default: on with bindings or tool calls).
    public var builtinFunctions: Bool?
    /// Teach answers that edit the previous program.
    public var editMode: Bool?
    /// Teach answers that mix text and code fences.
    public var inlineMode: Bool?

    public init(
        preamble: String? = nil,
        additionalRules: [String] = [],
        examples: [String] = [],
        toolExamples: [String] = [],
        bindings: Bool? = nil,
        toolCalls: Bool? = nil,
        builtinFunctions: Bool? = nil,
        editMode: Bool? = nil,
        inlineMode: Bool? = nil
    ) {
        self.preamble = preamble
        self.additionalRules = additionalRules
        self.examples = examples
        self.toolExamples = toolExamples
        self.bindings = bindings
        self.toolCalls = toolCalls
        self.builtinFunctions = builtinFunctions
        self.editMode = editMode
        self.inlineMode = inlineMode
    }

    /// The JSON object the spec file holds under `promptOptions`, in lang-core's field order, without
    /// the options left unset.
    var value: OpenUIValue {
        var fields: [(String, OpenUIValue)] = []
        func flag(_ key: String, _ value: Bool?) { if let value { fields.append((key, .bool(value))) } }
        func strings(_ key: String, _ value: [String]) {
            if !value.isEmpty { fields.append((key, .array(value.map { .string($0) }))) }
        }
        flag("editMode", editMode)
        flag("inlineMode", inlineMode)
        flag("toolCalls", toolCalls)
        flag("bindings", bindings)
        flag("builtinFunctions", builtinFunctions)
        if let preamble { fields.append(("preamble", .string(preamble))) }
        strings("examples", examples)
        strings("toolExamples", toolExamples)
        strings("additionalRules", additionalRules)
        return .record(fields)
    }
}

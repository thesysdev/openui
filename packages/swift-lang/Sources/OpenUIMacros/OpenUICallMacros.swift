// `@OpenUIAction` (react-lang `defineAction`), `@OpenUIFunction` (react-lang `defineFunction`) and
// `@OpenUITool` (lang-core `ToolSpec`): a struct's stored properties are the params in order, its
// `///` comment the description and its name the name the model writes (`@CopyToClipboard(...)`,
// `@Percent(...)`; a tool's name in snake_case, `Query("search_flights", ...)`), or `@OpenUIName`'s
// (`@OpenUIName("Range") @OpenUIFunction struct RangeOf` is `@Range(...)`). The expansion is an
// `OpenUIActionDefinition` / `OpenUIFunctionDefinition` / `OpenUIToolDefinition` with
// `OpenUIProp._typed` params.
import SwiftDiagnostics
import SwiftSyntax
import SwiftSyntaxMacros

/// lang-core's built-in calls and reserved names (a library action or function may not use them).
let reservedCallNames: Set<String> = [
    "Count", "First", "Last", "Sum", "Avg", "Min", "Max", "Sort", "Filter", "Round", "Abs", "Floor", "Ceil", "Each",
    "Run", "ToAssistant", "OpenUrl", "Set", "Reset", "Action", "Query", "Mutation",
]

/// The params of an action, function or tool struct.
struct CallModel {
    let name: String
    let description: String
    let params: [PropModel]
    let access: String

    static func read(_ node: AttributeSyntax, _ decl: some DeclGroupSyntax, kind: String,
                     _ context: some MacroExpansionContext) -> (CallModel, StructDeclSyntax)? {
        // A tool's name is its own (snake_case), so the rules of names the model writes after `@`
        // do not apply to it.
        let calledWithAt = kind != "Tool"
        guard let s = decl.as(StructDeclSyntax.self) else {
            context.diagnose(Diagnostic(node: node, message: OpenUIDiagnostic.error("@OpenUI\(kind) applies to a struct")))
            return nil
        }
        // `@OpenUIName("x")` names it instead of the type (its peer macro reports a bad argument).
        let renamed = Self.callNameAttribute(s.attributes)
        let given = renamed.flatMap { calledWithAt ? PropReader.promptNameArgument($0) : toolNameArgument($0) }
        if renamed != nil && given == nil { return nil }
        let name = given ?? s.name.text
        let at: Syntax = renamed.map(Syntax.init) ?? Syntax(s.name)
        guard !calledWithAt || name.unicodeScalars.first.map(CharacterSet.uppercase) == true else {
            let fix = given == nil ? "rename `\(name)` to `\(name.capitalizedFirst)`" : "`@OpenUIName(\"\(name.capitalizedFirst)\")`"
            context.diagnose(Diagnostic(node: at, message: OpenUIDiagnostic.error(
                "the model calls a library \(kind.lowercased()) by its name in PascalCase: \(fix)")))
            return nil
        }
        if calledWithAt && reservedCallNames.contains(name) {
            context.diagnose(Diagnostic(node: at, message: OpenUIDiagnostic.error(
                "`\(name)` is a built-in of OpenUI Lang (@\(name)); give the \(kind.lowercased()) another name")))
            return nil
        }
        if s.genericParameterClause != nil {
            context.diagnose(Diagnostic(node: s.name, message: OpenUIDiagnostic.error("a library \(kind.lowercased()) cannot be generic")))
            return nil
        }
        if s.memberBlock.members.contains(where: { $0.decl.is(InitializerDeclSyntax.self) }) {
            context.diagnose(Diagnostic(node: s.name, message: OpenUIDiagnostic.error(
                "@OpenUI\(kind) needs the memberwise initializer; move your init into an extension")))
            return nil
        }
        var failed = false
        var params: [PropModel] = []
        for member in s.memberBlock.members {
            guard let v = member.decl.as(VariableDeclSyntax.self) else { continue }
            switch PropReader.read(v, owner: .call, context) {
            case .props(let found): params.append(contentsOf: found)
            case .failed: failed = true
            case .skip: continue
            }
        }
        if failed || !PropReader.checkUniqueNames(params, context) { return nil }
        let modifiers = s.modifiers.map(\.name.text)
        let access = modifiers.first { ["public", "package"].contains($0) }.map { $0 + " " } ?? ""
        return (CallModel(name: name, description: Docs.summary(s.leadingTrivia), params: params, access: access), s)
    }

    /// The `@OpenUIName` attribute among `attributes`.
    static func callNameAttribute(_ attributes: AttributeListSyntax) -> AttributeSyntax? {
        attributes.compactMap { $0.as(AttributeSyntax.self) }.first { PropReader.nameAttributes.contains($0.attributeName.trimmedDescription) }
    }

    func with(name: String) -> CallModel { CallModel(name: name, description: description, params: params, access: access) }

    var paramDeclarations: String { params.map(\.declaration).joined(separator: ",\n        ") }

    /// Reads the params from `reader` (`args.read`) and builds the struct.
    func construction(_ reader: String) -> [String] {
        params.map { $0.valueRead(reader, into: "__openUI_\($0.label)")! }
    }

    var memberwise: String { "(" + params.map { "\($0.label): __openUI_\($0.label)" }.joined(separator: ", ") + ")" }

    /// `openUIMake(_:)`: the struct from the params of a press or a tool call (nil when they do not fit).
    var make: DeclSyntax {
        let reads = params.isEmpty ? [] : ["let openUIArguments = OpenUIObjectValues(value: openUIParams)"]
        let lines = reads + construction("openUIArguments.read") + ["return Self\(memberwise)"]
        return """
            nonisolated static func openUIMake(_ openUIParams: OpenUIValue) -> Self? {
                \(raw: lines.joined(separator: "\n    "))
            }
            """
    }

    /// The extension with the conformance and `init?(openUIParams:)`.
    func paramsExtension(_ type: some TypeSyntaxProtocol, conformingTo proto: String) throws -> ExtensionDeclSyntax {
        try cast("""
        extension \(type.trimmed): nonisolated \(raw: proto) {
            nonisolated \(raw: access)init?(openUIParams: OpenUIValue) {
                guard let openUIMade = Self.openUIMake(openUIParams) else {
                    return nil
                }
                self = openUIMade
            }
        }
        """)
    }
}

/// `@OpenUIAction struct CopyToClipboard { var text: String }`. The definition goes in the struct's
/// body (where the param types are in scope), the conformance in an extension.
public struct OpenUIActionMacro: ExtensionMacro, MemberMacro {
    public static func expansion(of node: AttributeSyntax, attachedTo decl: some DeclGroupSyntax,
                                 providingExtensionsOf type: some TypeSyntaxProtocol, conformingTo protocols: [TypeSyntax],
                                 in context: some MacroExpansionContext) throws -> [ExtensionDeclSyntax] {
        guard let (model, _) = CallModel.read(node, decl, kind: "Action", context) else { return [] }
        return [try model.paramsExtension(type, conformingTo: "OpenUIActionType")]
    }

    public static func expansion(of node: AttributeSyntax, providingMembersOf decl: some DeclGroupSyntax,
                                 conformingTo protocols: [TypeSyntax], in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        guard let (model, _) = CallModel.read(node, decl, kind: "Action", SilentContext(context)) else { return [] }
        return [
            """
            nonisolated \(raw: model.access)static let openUIAction = OpenUIActionDefinition(
                name: \(literal: model.name),
                description: \(literal: model.description),
                params: [
                    \(raw: model.paramDeclarations)
                ]
            )
            """,
            model.make,
        ]
    }
}

/// `@OpenUIFunction struct Percent { var part: Double; var total: Double; func callAsFunction() -> Double }`.
public struct OpenUIFunctionMacro: ExtensionMacro, MemberMacro {
    public static func expansion(of node: AttributeSyntax, attachedTo decl: some DeclGroupSyntax,
                                 providingExtensionsOf type: some TypeSyntaxProtocol, conformingTo protocols: [TypeSyntax],
                                 in context: some MacroExpansionContext) throws -> [ExtensionDeclSyntax] {
        guard read(node, decl, context) != nil else { return [] }
        return [try cast("extension \(type.trimmed): nonisolated OpenUIFunctionType {\n}")]
    }

    public static func expansion(of node: AttributeSyntax, providingMembersOf decl: some DeclGroupSyntax,
                                 conformingTo protocols: [TypeSyntax], in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        guard let (model, returns, throwing) = read(node, decl, SilentContext(context)) else { return [] }
        let lines = model.construction("openUIArguments.read") + ["return \(throwing ? "try " : "")Self\(model.memberwise)()"]
        return [
            """
            nonisolated \(raw: model.access)static let openUIFunction = OpenUIFunctionDefinition(
                name: \(literal: model.name),
                description: \(literal: model.description),
                params: [
                    \(raw: model.paramDeclarations)
                ],
                returns: (\(raw: returns)).self
            ) { openUIArguments in
                \(raw: lines.joined(separator: "\n    "))
            }
            """,
        ]
    }

    /// The params, the result type and whether `callAsFunction()` throws.
    static func read(_ node: AttributeSyntax, _ decl: some DeclGroupSyntax,
                     _ context: some MacroExpansionContext) -> (CallModel, String, Bool)? {
        guard let (model, s) = CallModel.read(node, decl, kind: "Function", context) else { return nil }
        let calls = s.memberBlock.members.compactMap { $0.decl.as(FunctionDeclSyntax.self) }
            .filter { $0.name.text == "callAsFunction" && !$0.modifiers.contains { $0.name.text == "static" } }
        guard let call = calls.first(where: { $0.signature.parameterClause.parameters.isEmpty }) else {
            context.diagnose(Diagnostic(node: s.name, message: OpenUIDiagnostic.error(
                "declare the function's result as `func callAsFunction() -> Result` (no parameters: the stored properties are the params)")))
            return nil
        }
        guard let returns = call.signature.returnClause?.type else {
            context.diagnose(Diagnostic(node: call.name, message: OpenUIDiagnostic.error(
                "`callAsFunction()` returns the function's result: add its type (`-> Double`)")))
            return nil
        }
        if call.signature.effectSpecifiers?.asyncSpecifier != nil {
            context.diagnose(Diagnostic(node: call.name, message: OpenUIDiagnostic.error(
                "a library function runs while the program is evaluated: `callAsFunction()` cannot be async")))
            return nil
        }
        if call.modifiers.contains(where: { $0.name.text == "mutating" }) {
            context.diagnose(Diagnostic(node: call.name, message: OpenUIDiagnostic.error("`callAsFunction()` cannot be mutating")))
            return nil
        }
        return (model, returns.trimmedDescription, call.signature.effectSpecifiers?.throwsClause != nil)
    }
}

/// `@OpenUITool struct SearchFlights { var from: String }`, `@OpenUITool(returns: [Flight].self)`;
/// `@OpenUIName("find_flights")` names it.
public struct OpenUIToolMacro: ExtensionMacro, MemberMacro {
    public static func expansion(of node: AttributeSyntax, attachedTo decl: some DeclGroupSyntax,
                                 providingExtensionsOf type: some TypeSyntaxProtocol, conformingTo protocols: [TypeSyntax],
                                 in context: some MacroExpansionContext) throws -> [ExtensionDeclSyntax] {
        guard let (model, _) = read(node, decl, context) else { return [] }
        return [try model.paramsExtension(type, conformingTo: "OpenUIToolType")]
    }

    public static func expansion(of node: AttributeSyntax, providingMembersOf decl: some DeclGroupSyntax,
                                 conformingTo protocols: [TypeSyntax], in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        guard let (model, result) = read(node, decl, SilentContext(context)) else { return [] }
        return [
            "\(raw: model.access)typealias OpenUIResult = \(raw: result)",
            """
            nonisolated \(raw: model.access)static let openUITool = OpenUIToolDefinition(
                name: \(literal: model.name),
                description: \(literal: model.description),
                params: [
                    \(raw: model.paramDeclarations)
                ],
                returns: (\(raw: result)).self
            )
            """,
            model.make,
        ]
    }

    /// The params (the name: `@OpenUIName`'s, else the type's in snake_case) and the result type
    /// (`OpenUINoResult` without `returns:`).
    static func read(_ node: AttributeSyntax, _ decl: some DeclGroupSyntax,
                     _ context: some MacroExpansionContext) -> (CallModel, String)? {
        var returns: String?
        for arg in node.arguments?.as(LabeledExprListSyntax.self) ?? [] where arg.label?.text == "returns" {
            guard let member = arg.expression.as(MemberAccessExprSyntax.self), member.declName.baseName.text == "self",
                  let base = member.base else {
                context.diagnose(Diagnostic(node: arg.expression, message: OpenUIDiagnostic.error(
                    "write the result type as `returns: Type.self` (`returns: [Flight].self`)")))
                return nil
            }
            returns = base.trimmedDescription
        }
        guard let (model, s) = CallModel.read(node, decl, kind: "Tool", context) else { return nil }
        let named = CallModel.callNameAttribute(s.attributes) == nil ? model.with(name: snakeCase(model.name)) : model
        return (named, returns ?? "OpenUINoResult")
    }
}

/// The text of a tool's `@OpenUIName("find_flights")`: a string literal of letters, digits, `_`,
/// `.` or `-`, starting with a letter or `_` (nil: anything else).
func toolNameArgument(_ attribute: AttributeSyntax) -> String? {
    guard let args = attribute.arguments?.as(LabeledExprListSyntax.self), args.count == 1, let only = args.first,
          only.label == nil, let text = only.expression.as(StringLiteralExprSyntax.self)?.plainText,
          let first = text.unicodeScalars.first else { return nil }
    func letter(_ c: Unicode.Scalar) -> Bool { ("a"..."z").contains(c) || ("A"..."Z").contains(c) || c == "_" }
    guard letter(first), text.unicodeScalars.allSatisfy({ letter($0) || ("0"..."9").contains($0) || $0 == "." || $0 == "-" }) else { return nil }
    return text
}

/// A type name in snake_case, an acronym kept as one word: `SearchFlights` → `search_flights`,
/// `GetURLPreview` → `get_url_preview`, `HTTPServer2` → `http_server2`.
func snakeCase(_ name: String) -> String {
    let chars = Array(name)
    var out = ""
    for (i, c) in chars.enumerated() {
        guard c.isUppercase else { out.append(c); continue }
        if i > 0 {
            let previous = chars[i - 1]
            let nextIsLower = i + 1 < chars.count && chars[i + 1].isLowercase
            if previous.isLowercase || previous.isNumber || (previous.isUppercase && nextIsLower) { out += "_" }
        }
        out += c.lowercased()
    }
    return out
}

private enum CharacterSet {
    static func uppercase(_ c: Unicode.Scalar) -> Bool { c.properties.isUppercase }
}

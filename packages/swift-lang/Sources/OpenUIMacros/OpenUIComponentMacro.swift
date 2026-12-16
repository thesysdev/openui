// `@OpenUIComponent` on a SwiftUI view: a component. `@OpenUIModel` on a struct: a named model (data
// a parent reads, listed like a component); `@OpenUIModel(.inline)` on a struct: an inline object
// type; `@OpenUIModel` on an enum: a union. Reads the type's stored properties or cases (order,
// type, initial value, `///` comment, `@OpenUIName` name) and emits members and an extension that
// build it (`OpenUIComponentDefinition._typedComponent` / `._typedModel`, `OpenUIProp._typed`,
// `OpenUIComponentContext._read`, `_openUIBinding`). Syntax only: every Swift type maps to a prop
// type through the `OpenUIPropValue` protocol, so the compiler checks types.
// Mistakes the macro can see are reported on the declaration.
import SwiftCompilerPlugin
import SwiftDiagnostics
import SwiftSyntax
import SwiftSyntaxMacros

@main
struct OpenUIMacrosPlugin: CompilerPlugin {
    let providingMacros: [Macro.Type] = [OpenUIComponentMacro.self, OpenUIModelMacro.self, OpenUIActionMacro.self,
                                            OpenUIFunctionMacro.self, OpenUIToolMacro.self, OpenUINameMacro.self,
                                            OpenUIBodyMacro.self]
}

/// `@OpenUIComponent` (named by `@OpenUIName`, else the type): a component, on a `View` struct only. The
/// members that name prop types (the definition, the value made from an element) go in the struct's
/// body, where every type the properties name is in scope (a type nested next to this one too); the
/// extension adds the conformances; the `body` gets `@_OpenUIBody`, which draws it as the element
/// the value was made from (its own trigger, wherever a parent draws the struct).
public struct OpenUIComponentMacro: ExtensionMacro, MemberMacro, MemberAttributeMacro {
    public static func expansion(of node: AttributeSyntax, attachedTo decl: some DeclGroupSyntax,
                                 providingExtensionsOf type: some TypeSyntaxProtocol, conformingTo protocols: [TypeSyntax],
                                 in context: some MacroExpansionContext) throws -> [ExtensionDeclSyntax] {
        guard let model = read(node, decl, context) else { return [] }
        // A `body` written in an extension gets no `@_OpenUIBody`, so it would draw without the
        // element's context (its state, forms, actions): only a body inside the struct is wrapped.
        if !decl.memberBlock.members.contains(where: { isBody($0.decl) }) {
            context.error("declare `var body` inside the @OpenUIComponent struct, not in an extension; OpenUI wraps it",
                          at: decl.as(StructDeclSyntax.self).map { Syntax($0.name) } ?? Syntax(node))
        }
        return [try model.componentExtension(type)]
    }

    public static func expansion(of node: AttributeSyntax, providingMembersOf decl: some DeclGroupSyntax,
                                 conformingTo protocols: [TypeSyntax], in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        guard let model = read(node, decl, SilentContext(context)) else { return [] }
        return model.componentMembers
    }

    /// `@_OpenUIBody` on the view's `body` (a computed `var body`).
    public static func expansion(of node: AttributeSyntax, attachedTo decl: some DeclGroupSyntax,
                                 providingAttributesFor member: some DeclSyntaxProtocol,
                                 in context: some MacroExpansionContext) throws -> [AttributeSyntax] {
        guard isBody(member), read(node, decl, SilentContext(context)) != nil else { return [] }
        return ["@_OpenUIBody"]
    }

    /// The view's `body`: one computed instance `var body`.
    static func isBody(_ member: some DeclSyntaxProtocol) -> Bool {
        guard let v = member.as(VariableDeclSyntax.self), v.bindings.count == 1, let binding = v.bindings.first else { return false }
        return binding.pattern.trimmedDescription == "body" && PropReader.isComputed(binding)
            && !v.modifiers.contains(where: { ["static", "class"].contains($0.name.text) })
    }

    static func read(_ node: AttributeSyntax, _ decl: some DeclGroupSyntax, _ context: some MacroExpansionContext) -> ComponentModel? {
        guard let s = decl.as(StructDeclSyntax.self) else {
            if decl.is(EnumDeclSyntax.self) {
                context.diagnose(replaceAttribute(node, with: "OpenUIModel",
                                                  "@OpenUIComponent is for views; an enum is a union (data): use @OpenUIModel"))
            } else {
                context.error("@OpenUIComponent applies to a SwiftUI View struct; use @OpenUIModel for data (a struct or an enum)", at: node)
            }
            return nil
        }
        return ComponentModel.read(node, s, owner: .component, context)
    }
}

/// `@_OpenUIBody` (added by `@OpenUIComponent` to `body`): the body's statements drawn inside
/// `_OpenUIComponentBody`, with the element the struct was made from.
public struct OpenUIBodyMacro: BodyMacro {
    public static func expansion(of node: AttributeSyntax,
                                 providingBodyFor declaration: some DeclSyntaxProtocol & WithOptionalCodeBlockSyntax,
                                 in context: some MacroExpansionContext) throws -> [CodeBlockItemSyntax] {
        guard let body = declaration.body else { return [] }
        return ["_OpenUIComponentBody(_openUIOwner) {\(body.statements)\n}"]
    }
}

/// `@OpenUIName("x")`: the name the model sees. On a prop or param its prompt name; on a component
/// or named model its component name; on an action, function or tool the name the model calls
/// (`@Range(...)`, `Query("find_flights", ...)`); on an inline object, a union or a String/Int choice
/// enum the name the prompt prints for the type (lang-core `tagSchemaId`). The macro on the declaration reads
/// it (a named choice enum takes `@OpenUIModel` for that). Checked here: the argument is a name the
/// model can write, and the attribute is somewhere it means something.
public struct OpenUINameMacro: PeerMacro {
    public static func expansion(of node: AttributeSyntax, providingPeersOf declaration: some DeclSyntaxProtocol,
                                 in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        if declaration.is(VariableDeclSyntax.self) {
            // The struct's macro reads (and checks) a prop's name; here only that something reads it.
            let owners: Set<String> = ["OpenUIComponent", "OpenUIModel", "OpenUIAction", "OpenUIFunction", "OpenUITool"]
            let enclosing = context.lexicalContext.first?.as(StructDeclSyntax.self)
            let read = enclosing?.attributes.contains { attribute in
                guard let name = attribute.as(AttributeSyntax.self)?.attributeName.trimmedDescription else { return false }
                return owners.contains(name.split(separator: ".").last.map(String.init) ?? name)
            } ?? false
            if !read {
                context.error(
                    "@OpenUIName on a property names a prop of an @OpenUIComponent, @OpenUIModel, @OpenUIAction, @OpenUIFunction or @OpenUITool struct; nothing reads it here", at: node)
            }
            return []
        }
        if declaration.is(EnumCaseDeclSyntax.self) {
            context.error("a choice's wire value is the case's raw value: `case premiumEconomy = \"premium-economy\"`, not @OpenUIName", at: node)
            return []
        }
        guard declaration.is(StructDeclSyntax.self) || declaration.is(EnumDeclSyntax.self) else {
            context.error(
                "@OpenUIName goes on a component, a model, an action, a function, a tool, an inline object, a union, a choice enum or a prop", at: node)
            return []
        }
        let attributes = Syntax(declaration).asProtocol(DeclGroupSyntax.self)?.attributes ?? []
        func has(_ macro: String) -> Bool { attributes.named(macro) != nil }
        if has("OpenUITool") {
            // A tool's name is its own (`find_flights`), not a name written after `@`.
            if toolNameArgument(node) == nil {
                context.error(
                    "@OpenUIName on a tool takes its name as a string literal of letters, digits, `_`, `.` or `-` (`@OpenUIName(\"find_flights\")`)", at: node)
            }
            return []
        }
        if has("OpenUIAction") || has("OpenUIFunction") {
            if PropReader.promptNameArgument(node) == nil {
                context.error(PropReader.nameMessage, at: node)
            }
            return []
        }
        if PropReader.promptNameArgument(node) == nil {
            context.error(PropReader.nameMessage, at: node)
        } else if !has("OpenUIModel"), !has("OpenUIComponent") {
            context.error(
                "@OpenUIName names an @OpenUIComponent, @OpenUIModel, @OpenUIAction, @OpenUIFunction or @OpenUITool type; add @OpenUIModel (on a choice enum it writes the name into the type)", at: node)
        }
        return []
    }
}

/// `public ` or `package ` when the declaration has that access, else "": the access of the members
/// the macros add.
func accessPrefix(_ modifiers: DeclModifierListSyntax, in context: some MacroExpansionContext) -> String {
    func access(_ list: DeclModifierListSyntax) -> String? {
        list.map(\.name.text).first { ["public", "package", "internal", "fileprivate", "private"].contains($0) }
    }
    // A type with no access of its own in `public extension Outer { ... }` is public.
    let own = access(modifiers) ?? context.lexicalContext.first?.as(ExtensionDeclSyntax.self).flatMap { access($0.modifiers) }
    return own.flatMap { ["public", "package"].contains($0) ? $0 + " " : nil } ?? ""
}

/// `type` (the text of an `OpenUIPropType`) named `typeName` in the prompt, when it has one.
func namedPropType(_ typeName: String?, _ type: String) -> String {
    typeName.map { "OpenUIPropType.named(\($0.swiftLiteral), \(type))" } ?? type
}

/// The `@OpenUIModel` attribute among `attributes`.
func openUIModelAttribute(_ attributes: AttributeListSyntax) -> AttributeSyntax? {
    attributes.named("OpenUIModel")
}

/// The name an `@OpenUIName("x")` among `attributes` gives (nil: none, or not a valid name).
func openUIName(_ attributes: AttributeListSyntax) -> String? {
    attributes.named("OpenUIName").flatMap(PropReader.promptNameArgument)
}

/// `@OpenUIModel`: a type the model writes as data, not a drawn view. On a struct a named model
/// (`Series(name, values)`: listed like a component, its parent reads its fields); with `(.inline)`
/// an object type written inline (`{src, alt?}`); on an enum a union (one case per type, in case
/// order).
public struct OpenUIModelMacro: ExtensionMacro, MemberMacro {
    enum Model {
        /// A String or Int choice enum named by `@OpenUIName`: its `openUITypeName`.
        case choice(name: String, access: String)
        case union(UnionModel)
        case named(ComponentModel)
        case object(ComponentModel)
    }

    public static func expansion(of node: AttributeSyntax, attachedTo decl: some DeclGroupSyntax,
                                 providingExtensionsOf type: some TypeSyntaxProtocol, conformingTo protocols: [TypeSyntax],
                                 in context: some MacroExpansionContext) throws -> [ExtensionDeclSyntax] {
        switch read(node, decl, context) {
        case .choice?:
            // A choice already is a prop value (OpenUIChoice); the compiler asks this macro for the
            // conformances it lists that the declaration does not spell out.
            let wanted = protocols.map(\.trimmedDescription).filter { ["OpenUIPropValue", "OpenUIBindable"].contains($0) }
            return try wanted.map { try cast("extension \(type.trimmed): \(raw: $0) {\n}") }
        case .union(let model)?: return [try model.unionExtension(type)]
        case .named(let model)?: return [try model.componentExtension(type)]
        case .object(let model)?: return [try model.objectExtension(type)]
        case nil: return []
        }
    }

    public static func expansion(of node: AttributeSyntax, providingMembersOf decl: some DeclGroupSyntax,
                                 conformingTo protocols: [TypeSyntax], in context: some MacroExpansionContext) throws -> [DeclSyntax] {
        switch read(node, decl, SilentContext(context)) {
        case .choice(let name, let access)?:
            return ["nonisolated \(raw: access)static var openUITypeName: String? {\n    \(literal: name)\n}"]
        case .union(let model)?: return model.unionMembers
        case .named(let model)?: return model.modelMembers
        case .object(let model)?: return model.objectMembers
        case nil: return []
        }
    }

    static func read(_ node: AttributeSyntax, _ decl: some DeclGroupSyntax, _ context: some MacroExpansionContext) -> Model? {
        var inline = false
        if let args = node.arguments?.as(LabeledExprListSyntax.self), !args.isEmpty {
            let text = args.first?.expression.trimmedDescription
            guard args.count == 1, args.first?.label == nil, [".inline", "OpenUIModelKind.inline"].contains(text) else {
                context.error("@OpenUIModel takes no arguments (a named model) or `.inline` (an object written inline)", at: node)
                return nil
            }
            inline = true
        }
        if let e = decl.as(EnumDeclSyntax.self) {
            if inline {
                context.diagnose(replaceAttribute(node, with: "OpenUIModel",
                                                  "an @OpenUIModel enum is a union, written as its cases: drop `.inline`"))
                return nil
            }
            let inherits = e.inheritanceClause?.inheritedTypes.map { $0.type.trimmedDescription } ?? []
            if inherits.contains(where: { ["String", "Int"].contains($0) }), let name = openUIName(e.attributes) {
                if !GeneratedMembers.check(e.memberBlock, GeneratedMembers.choice, macro: "@OpenUIModel", context) { return nil }
                let access = accessPrefix(e.modifiers, in: context)
                return .choice(name: name, access: access)
            }
            return UnionModel.read(node, e, context).map(Model.union)
        }
        guard let s = decl.as(StructDeclSyntax.self) else {
            context.error("@OpenUIModel applies to a struct (an object type) or an enum (a union)", at: node)
            return nil
        }
        if s.isView {
            context.diagnose(replaceAttribute(node, with: "OpenUIComponent",
                                              "@OpenUIModel is for data; `\(s.name.text)` is a View, so it is a component: use @OpenUIComponent"))
            return nil
        }
        if inline { return ComponentModel.read(node, s, owner: .object, context).map(Model.object) }
        return ComponentModel.read(node, s, owner: .model, context).map(Model.named)
    }
}

/// The context of a macro's second role: the first role reports the diagnostics, this one reads
/// the same declaration again without reporting them twice.
final class SilentContext<Base: MacroExpansionContext>: MacroExpansionContext {
    let base: Base
    init(_ base: Base) { self.base = base }
    func makeUniqueName(_ name: String) -> TokenSyntax { base.makeUniqueName(name) }
    func diagnose(_ diagnostic: Diagnostic) {}
    func location(of node: some SyntaxProtocol, at position: PositionInSyntaxNode,
                  filePathMode: SourceLocationFilePathMode) -> AbstractSourceLocation? {
        base.location(of: node, at: position, filePathMode: filePathMode)
    }
    var lexicalContext: [Syntax] { base.lexicalContext }
}

/// An error on the attribute, with a fix-it that replaces it with `@<name>` (no arguments).
func replaceAttribute(_ node: AttributeSyntax, with name: String, _ message: String) -> Diagnostic {
    let replacement = node.with(\.attributeName, TypeSyntax(IdentifierTypeSyntax(name: .identifier(name))))
        .with(\.leftParen, nil).with(\.arguments, nil).with(\.rightParen, nil)
        .with(\.trailingTrivia, node.trailingTrivia)
    return Diagnostic(node: node, message: OpenUIDiagnostic.error(message),
                      fixIts: [FixIt(message: OpenUIFixIt("use @\(name)"),
                                     changes: [.replace(oldNode: Syntax(node), newNode: Syntax(replacement))])])
}

extension StructDeclSyntax {
    /// Declares `View` (or `SwiftUI.View`) in its inheritance clause.
    var isView: Bool {
        (inheritanceClause?.inheritedTypes ?? []).contains { ["View", "SwiftUI.View"].contains($0.type.trimmedDescription) }
    }
}

// MARK: The model of one struct

/// One prop: a stored property the model sets.
struct PropModel {
    enum Kind {
        /// Read with `context._read(T.self, name)`.
        case value
        /// `@OpenUIBinding var`: `context._openUIBinding(T.self, name)`.
        case binding
    }

    /// The prop's name in the prompt and spec: `@OpenUIName("body")`'s, else `label`.
    let name: String
    /// The property's Swift name without backticks: the memberwise initializer's label.
    let label: String
    /// The property's identifier as written (`` `default` `` keeps its backticks), for generated code.
    var identifier: String
    /// The `@OpenUIName` attribute that renamed it, and the property's pattern (for diagnostics).
    let nameAttribute: Syntax?
    let node: Syntax
    let kind: Kind
    /// The Swift type with one optional level removed (`String` for `String?`); a binding keeps it
    /// (`String?`), as its value type.
    let valueType: String
    let isOptional: Bool
    /// The initial value's expression.
    let defaultExpression: String?
    let doc: String
    /// The property's type as written.
    let declaredType: String

    /// Required for the model: not optional and no initial value (a binding too: the model then
    /// must pass a `$variable` or a literal).
    var isRequired: Bool { !isOptional && defaultExpression == nil }

    /// `OpenUIProp._typed(...)`.
    var declaration: String {
        var args = ["\(valueType).self", name.swiftLiteral]
        if isRequired { args.append("required: true") }
        if let d = defaultExpression { args.append("default: \(d)") }
        if case .binding = kind { args.append("bindable: true") }
        if !doc.isEmpty { args.append("description: \(doc.swiftLiteral)") }
        return "OpenUIProp._typed(\(args.joined(separator: ", ")))"
    }

    /// The statements reading this value prop with `reader` (`openUIContext.read`, `o.read`) into
    /// `local`; nil for a binding.
    func valueRead(_ reader: String, into local: String) -> String? {
        guard case .value = kind else { return nil }
        let read = "\(reader)(\(valueType).self, \(name.swiftLiteral))"
        if let d = defaultExpression {
            return "let \(local): \(isOptional ? valueType + "?" : valueType) = \(read) ?? \(d)"
        } else if isOptional {
            return "let \(local) = \(read)"
        }
        return "guard let \(local) = \(read) else { return nil }"
    }
}

struct ComponentModel {
    let name: String
    /// An inline object type's `@OpenUIName`: the prompt prints the name.
    let typeName: String?
    let description: String
    let props: [PropModel]
    let access: String

    /// Reads the struct, a component (`@OpenUIComponent`, a View), a named model (`@OpenUIModel`)
    /// or an object type (`@OpenUIModel(.inline)`); reports what it cannot use and returns nil if
    /// anything is an error.
    static func read(_ node: AttributeSyntax, _ s: StructDeclSyntax, owner: PropReader.Owner,
                     _ context: some MacroExpansionContext) -> ComponentModel? {
        let object = owner != .component
        let macroName = switch owner {
        case .component: "@OpenUIComponent"
        case .object: "@OpenUIModel(.inline)"
        default: "@OpenUIModel"
        }
        // `@OpenUIName("Text")`: the component's (or model's, or inline object type's) prompt name.
        let given = openUIName(s.attributes)
        let name = given ?? s.name.text
        if !object && !s.isView {
            context.diagnose(replaceAttribute(node, with: "OpenUIModel",
                                              "@OpenUIComponent is for views; `\(s.name.text)` is not a View, so it is data: use @OpenUIModel"))
            return nil
        }
        // A view parameter (`struct Panel<Content: View>` with `@ViewBuilder var content: Content`)
        // cannot be filled by the model: children are `OpenUIChildren`.
        if s.genericParameterClause != nil {
            context.error(object ? "\(macroName) struct cannot be generic"
                : "\(macroName) cannot be generic: a component's children are `var content: OpenUIChildren` (any components), not @ViewBuilder content; use OpenUIChildren",
                at: s.name)
            return nil
        }
        // The expansion builds the value with the memberwise initializer, which Swift leaves out
        // when the struct declares an init of its own (an init in an extension keeps it).
        if s.memberBlock.members.contains(where: { $0.decl.is(InitializerDeclSyntax.self) }) {
            context.error("\(macroName) needs the memberwise initializer; move your init into an extension", at: s.name)
            return nil
        }
        let generated = switch owner {
        case .component: GeneratedMembers.component
        case .object: GeneratedMembers.object
        default: GeneratedMembers.model
        }
        if !GeneratedMembers.check(s.memberBlock, generated, macro: macroName, context) { return nil }
        // The expansion stores the element, which is not Equatable.
        if owner == .component, let eq = s.inheritanceClause?.inheritedTypes.first(where: {
            ["Equatable", "Hashable"].contains($0.type.trimmedDescription)
        }) {
            context.error("an @OpenUIComponent view cannot be \(eq.type.trimmedDescription) (it holds its element); compare its props instead",
                          at: eq.type)
            return nil
        }
        // A stored property inside `#if` is not read as a prop (it would be silently left out).
        for member in s.memberBlock.members {
            guard let ifConfig = member.decl.as(IfConfigDeclSyntax.self) else { continue }
            for clause in ifConfig.clauses {
                guard case .decls(let decls) = clause.elements else { continue }
                for case let v? in decls.map({ $0.decl.as(VariableDeclSyntax.self) }) {
                    switch PropReader.read(v, owner: owner, context) {
                    case .skip: continue
                    case .failed: return nil
                    case .props:
                        context.error("a prop inside #if is not read; declare it outside the #if", at: v)
                        return nil
                    }
                }
            }
        }

        var failed = false
        var props: [PropModel] = []
        for member in s.memberBlock.members {
            guard let v = member.decl.as(VariableDeclSyntax.self) else { continue }
            switch PropReader.read(v, owner: owner, context) {
            case .props(let found): props.append(contentsOf: found)
            case .skip: continue
            case .failed: failed = true
            }
        }
        if failed || !PropReader.checkUniqueNames(props, context) { return nil }
        // An inline object's type is written out in full wherever it is used, so one that holds
        // itself would be infinite. A named model or a component is referred to by name instead.
        if owner == .object, let own = props.first(where: { mentions($0.declaredType, s.name.text) }) {
            context.error(
                "an inline object cannot hold itself (`\(own.label): \(own.declaredType)`): drop `.inline` to make `\(s.name.text)` a named model, which is referred to by name", at: own.node)
            return nil
        }

        let access = accessPrefix(s.modifiers, in: context)
        return ComponentModel(name: name, typeName: owner == .object ? given : nil,
                              description: Docs.summary(s.leadingTrivia), props: props, access: access)
    }

    // MARK: Expansion

    private var propDeclarations: String {
        props.map(\.declaration).joined(separator: ",\n        ")
    }

    /// The body of `openUIMake`, the factory the runtime calls for each element: the props read from
    /// the element, the memberwise initializer (the only construction), then the bindings set (and,
    /// for a component, the element it was made from). A factory, not an `init`: an init in an
    /// extension would have to delegate to the memberwise initializer before taking the made value,
    /// as a `let` with a value (`let spacing = 8.0`) may be set only once.
    private func make(owned: Bool) -> String {
        var lines: [String] = []
        var args: [String] = []
        var bindings: [String] = []
        for p in props {
            let local = "__openUI_\(p.label)"
            switch p.kind {
            case .binding:
                let fallback = p.defaultExpression.map { ", default: \($0)" } ?? ""
                lines.append("let \(local) = openUIContext._openUIBinding(\(p.valueType).self, \(p.name.swiftLiteral)\(fallback))")
                // The memberwise initializer takes the wrapped value: any, then the binding is set.
                args.append("\(p.label): (\(p.valueType)).openUIEmpty")
                bindings.append("openUIMade._\(p.label) = \(local)")
            case .value:
                lines.append(p.valueRead("openUIContext._read", into: local)!)
                args.append("\(p.label): \(local)")
            }
        }
        lines.append("\(bindings.isEmpty && !owned ? "let" : "var") openUIMade = Self(\(args.joined(separator: ", ")))")
        lines.append(contentsOf: bindings)
        if owned { lines.append("openUIMade._openUIOwner = openUIContext._owner") }
        lines.append("return openUIMade")
        return lines.joined(separator: "\n    ")
    }

    /// The name as a literal: a prop that refers to this type (`var replies: [Comment]`) reads it,
    /// never `openUIComponent`, which may be the one being built.
    var nameMember: DeclSyntax {
        """
        nonisolated \(raw: access)static var openUIComponentName: String {
            \(literal: name)
        }
        """
    }

    var componentMembers: [DeclSyntax] {
        [
            """
            nonisolated \(raw: access)static let openUIComponent = OpenUIComponentDefinition._typedComponent(
                Self.self,
                name: \(literal: name),
                description: \(literal: description),
                props: [
                    \(raw: propDeclarations)
                ]
            )
            """,
            nameMember,
            """
            @MainActor \(raw: access)static func openUIMake(_ openUIContext: OpenUIComponentContext) -> Self? {
                \(raw: make(owned: true))
            }
            """,
            """
            \(raw: access)var _openUIOwner: _OpenUIOwner? = nil
            """,
        ]
    }

    /// A named model: a component with no view (react-ui's chart Series, TabItem), read by its
    /// parent through a prop of its type.
    var modelMembers: [DeclSyntax] {
        [
            """
            nonisolated \(raw: access)static let openUIComponent = OpenUIComponentDefinition._typedModel(
                name: \(literal: name),
                description: \(literal: description),
                props: [
                    \(raw: propDeclarations)
                ]
            )
            """,
            nameMember,
            """
            @MainActor \(raw: access)static func openUIMake(_ openUIContext: OpenUIComponentContext) -> Self? {
                \(raw: make(owned: false))
            }
            """,
        ]
    }

    func componentExtension(_ type: some TypeSyntaxProtocol) throws -> ExtensionDeclSyntax {
        let decl: DeclSyntax = """
        extension \(type.trimmed): nonisolated OpenUIComponentType, nonisolated OpenUIPropValue {
        }
        """
        return try cast(decl)
    }

    /// The fields read with `reader` into locals, then `return Self(...)`.
    private func objectReads(_ reader: String) -> String {
        (props.map { $0.valueRead(reader, into: "__openUI_\($0.label)")! }
         + ["return Self(" + props.map { "\($0.label): __openUI_\($0.label)" }.joined(separator: ", ") + ")"])
            .joined(separator: "\n    ")
    }

    /// An object type (`z.object`): its type and its value read from an object.
    var objectMembers: [DeclSyntax] {
        [
            """
            nonisolated \(raw: access)static var openUIPropType: OpenUIPropType {
                \(raw: namedPropType(typeName, "OpenUIPropType.object([\n        \(propDeclarations)\n    ])"))
            }
            """,
            """
            @MainActor \(raw: access)static func _openUIDecode(_ openUIValue: OpenUIValue, in openUIScope: OpenUIValueScope) -> Self? {
                guard let openUIFields = OpenUIObjectFields(openUIValue, in: openUIScope) else {
                    return nil
                }
                \(raw: objectReads("openUIFields.read"))
            }
            """,
            """
            nonisolated \(raw: access)static func _openUIMake(_ openUIValue: OpenUIValue) -> Self? {
                guard let openUIFields = OpenUIObjectValues(openUIValue) else {
                    return nil
                }
                \(raw: objectReads("openUIFields.read"))
            }
            """,
        ]
    }

    func objectExtension(_ type: some TypeSyntaxProtocol) throws -> ExtensionDeclSyntax {
        let pairs = props.map { "(\($0.name.swiftLiteral), \($0.identifier).openUIValue)" }.joined(separator: ", ")
        let decl: DeclSyntax = """
        extension \(type.trimmed): nonisolated OpenUIPropValue {
            nonisolated \(raw: access)var openUIValue: OpenUIValue {
                OpenUIObjectValues.record([\(raw: pairs)])
            }
        }
        """
        return try cast(decl)
    }
}

// MARK: Unions

/// `@OpenUIModel enum Media { case image(ImageCard); case caption(String) }`: a union, one case
/// per type, in case order. A case holding another union adds that union's cases in its place.
/// Draw the case you get with `switch` (no body is generated).
struct UnionModel {
    struct Case {
        let name: String
        let type: String
    }

    let cases: [Case]
    let access: String
    /// `@OpenUIName`: the prompt prints the name.
    let typeName: String?

    static func read(_ node: AttributeSyntax, _ e: EnumDeclSyntax, _ context: some MacroExpansionContext) -> UnionModel? {
        if e.genericParameterClause != nil {
            context.error("a union enum cannot be generic", at: e.name)
            return nil
        }
        if !GeneratedMembers.check(e.memberBlock, GeneratedMembers.union, macro: "@OpenUIModel", context) { return nil }
        let inherits = e.inheritanceClause?.inheritedTypes.map { $0.type.trimmedDescription } ?? []
        if let raw = inherits.first(where: { ["String", "Int"].contains($0) }) {
            context.error(
                "a \(raw) enum is a choice, not a union: drop @OpenUIModel and conform it to OpenUIChoice (or name it with @OpenUIName)", at: e.name)
            return nil
        }
        var cases: [Case] = []
        for member in e.memberBlock.members {
            guard let decl = member.decl.as(EnumCaseDeclSyntax.self) else { continue }
            for element in decl.elements {
                guard let params = element.parameterClause?.parameters, params.count == 1, let only = params.first,
                      only.firstName == nil || only.firstName?.text == "_" else {
                    context.error(
                        "each case of a union holds one value of its type: `case \(element.name.text)(\(element.name.text.capitalizedFirst))`", at: element)
                    return nil
                }
                if only.defaultValue != nil {
                    context.error("a union case has no default value", at: element)
                    return nil
                }
                let type = only.type
                let problem: String? = switch TypeReader.classify(type) {
                case .unsupported(let message): message
                case .tuple: TypeReader.tupleMessage
                case .closure: "a closure is not a value the model can write"
                case .value: nil
                }
                if let problem {
                    context.error("case `\(element.name.text)`: \(problem)", at: only.type)
                    return nil
                }
                // A union's cases are written out in full wherever it is used: one that holds itself
                // (other than through a component or named model) would be infinite.
                if mentions(type.trimmedDescription, e.name.text) {
                    context.error(
                        "case `\(element.name.text)`: a union cannot hold itself; hold a component or a named model (@OpenUIModel struct) that holds it", at: only.type)
                    return nil
                }
                cases.append(Case(name: element.name.text, type: type.trimmedDescription))
            }
        }
        guard !cases.isEmpty else {
            context.error("a union needs at least one case", at: e.name)
            return nil
        }
        let access = accessPrefix(e.modifiers, in: context)
        return UnionModel(cases: cases, access: access, typeName: openUIName(e.attributes))
    }

    var unionMembers: [DeclSyntax] {
        let types = cases.map { "\($0.type).openUIPropType" }.joined(separator: ", ")
        // Two or more array cases: an array goes to the first case that keeps every item (zod's
        // first matching case), before the usual pass in which an array case drops items of another type.
        let arrays = cases.filter { $0.type.hasPrefix("[") && !$0.type.contains(":") }
        func exact(_ call: String, _ make: String) -> String {
            guard arrays.count > 1 else { return "" }
            return arrays.map { "if let v = \($0.type).\(call), v.count == openUIValue.arrayValue?.count {\n        return \(make)\($0.name)(v)\n    }\n    " }
                .joined()
        }
        let decode = exact("_openUIDecode(openUIValue, in: openUIScope)", ".") + cases.map { "if let v = \($0.type)._openUIDecode(openUIValue, in: openUIScope) {\n        return .\($0.name)(v)\n    }" }
            .joined(separator: "\n    ")
        // In a prop, a number or boolean that fits no case is the `String` case's text (JavaScript String(x)).
        let text = cases.first { $0.type == "String" }.map {
            "\n    switch openUIValue.kind {\n    case .number, .bool:\n        return .\($0.name)(openUIValue.displayString)\n    default:\n        break\n    }"
        } ?? ""
        let make = exact("_openUIMake(openUIValue)", "Self.") + cases.map { "if let v = \($0.type)._openUIMake(openUIValue) {\n        return Self.\($0.name)(v)\n    }" }
            .joined(separator: "\n    ")
        let values = cases.map { "case .\($0.name)(let v):\n        return v.openUIValue" }.joined(separator: "\n    ")
        return [
            """
            nonisolated \(raw: access)static var openUIPropType: OpenUIPropType {
                \(raw: namedPropType(typeName, "OpenUIPropType.union(flattening: [\(types)])"))
            }
            """,
            """
            @MainActor \(raw: access)static func _openUIDecode(_ openUIValue: OpenUIValue, in openUIScope: OpenUIValueScope) -> Self? {
                \(raw: decode)\(raw: text)
                return nil
            }
            """,
            """
            nonisolated \(raw: access)static func _openUIMake(_ openUIValue: OpenUIValue) -> Self? {
                \(raw: make)
                return nil
            }
            """,
            """
            nonisolated \(raw: access)var openUIValue: OpenUIValue {
                switch self {
                \(raw: values)
                }
            }
            """,
        ]
    }

    /// The first case holding a scalar or an array: a union with one can be `@OpenUIBinding`
    /// (react-lang `reactive(z.union([z.string(), z.number()]))`), shown as that case's empty value
    /// until a value arrives.
    var emptyCase: Case? {
        let scalars: Set<String> = ["String", "Int", "Double", "Float", "CGFloat", "Bool"]
        return cases.first { scalars.contains($0.type) || $0.type.hasPrefix("[") }
    }

    func unionExtension(_ type: some TypeSyntaxProtocol) throws -> ExtensionDeclSyntax {
        guard let c = emptyCase else { return try cast("extension \(type.trimmed): nonisolated OpenUIPropValue {\n}") }
        return try cast("""
            extension \(type.trimmed): nonisolated OpenUIPropValue, nonisolated OpenUIBindable {
                nonisolated \(raw: access)static var openUIEmpty: Self {
                    .\(raw: c.name)((\(raw: c.type)).openUIEmpty)
                }
            }
            """)
    }
}

// MARK: Shared

func cast(_ decl: DeclSyntax) throws -> ExtensionDeclSyntax {
    guard let ext = decl.as(ExtensionDeclSyntax.self) else { throw OpenUIMacroError("internal: the expansion is not an extension") }
    return ext
}

struct OpenUIMacroError: Error, CustomStringConvertible {
    let description: String
    init(_ description: String) { self.description = description }
}

extension String {
    /// A Swift string literal of this text.
    var swiftLiteral: String {
        var out = "\""
        for c in unicodeScalars {
            switch c {
            case "\\": out += "\\\\"
            case "\"": out += "\\\""
            case "\n": out += "\\n"
            case "\r": out += "\\r"
            case "\t": out += "\\t"
            default: out.unicodeScalars.append(c)
            }
        }
        return out + "\""
    }

    var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() }
}

extension StringLiteralExprSyntax {
    /// The literal's text when it has no interpolation.
    var plainText: String? {
        var out = ""
        for segment in segments {
            guard let s = segment.as(StringSegmentSyntax.self) else { return nil }
            out += s.content.text
        }
        return out
    }
}

/// Whether the type written as `type` names `own` (or `Self`): `[Tree]`, `Tree?`, `[String: Tree]`.
func mentions(_ type: String, _ own: String) -> Bool {
    var word = ""
    for c in type + " " {
        if c.isLetter || c.isNumber || c == "_" { word.append(c); continue }
        if word == own || word == "Self" { return true }
        word = ""
    }
    return false
}

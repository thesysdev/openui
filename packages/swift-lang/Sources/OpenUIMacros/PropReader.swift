// Which stored properties are props, and the diagnostics for the ones the macro cannot use.
import SwiftDiagnostics
import SwiftSyntax
import SwiftSyntaxMacros

enum PropReader {
    enum Result {
        case props([PropModel])
        /// Not a prop (computed, wrapped, private, static, a constant).
        case skip
        /// An error was reported.
        case failed
    }

    /// What the properties belong to: a component (a View), a named model (an `@OpenUIModel`
    /// struct), an inline object (an `@OpenUIModel(.inline)` struct), or the params of a library
    /// action, function or tool.
    enum Owner {
        case component, model, object, call

        /// What the owner is called in messages.
        var noun: String {
            switch self {
            case .component: return "a component"
            case .model: return "an @OpenUIModel struct"
            case .object: return "an @OpenUIModel(.inline) struct"
            case .call: return "a library action, function or tool"
            }
        }

        /// Why a closure cannot be the property `name`, and what to write.
        func closureMessage(_ name: String) -> String {
            switch self {
            case .component:
                return "`\(name)`: a closure is not a prop. An action is `var \(name): OpenUIActionPlan?` (call it, `\(name)?()`); "
                    + "children are `OpenUIChildren`"
            case .model, .object:
                return "`\(name)`: a closure is not a field. \(noun.capitalizedFirst) holds what the model writes: values, "
                    + "@OpenUIModel types and component types"
            case .call:
                return "`\(name)`: a closure is not a param. A library action, function or tool takes data the model writes: "
                    + "values and @OpenUIModel types"
            }
        }
    }

    /// What `@OpenUIName` takes.
    static let nameMessage = "@OpenUIName takes the name as a string literal that is a name the model can write: a letter or _, "
        + "then letters, digits or _ (`@OpenUIName(\"body\")`)"

    /// Property wrappers that need a value (an initial value or an initializer argument). Others
    /// (`@Environment(...)`, `@EnvironmentObject`, `@FocusState`, `@Namespace`, SwiftData's
    /// `@Query`, your own) may have none.
    static let valueWrappers: Set<String> = ["State", "StateObject", "ObservedObject", "Bindable", "GestureState", "ScaledMetric"]

    /// An attribute's name without its module (`SwiftUI.State` → `State`).
    static func baseName(_ attribute: AttributeSyntax) -> String {
        let name = attribute.attributeName.trimmedDescription
        return name.split(separator: ".").last.map(String.init) ?? name
    }

    /// Reads one stored property declaration. `@OpenUIBinding` makes a two-way prop; any other
    /// attribute (`@State`, `@Environment`, ...) makes the view's own state, not a prop.
    static func read(_ v: VariableDeclSyntax, owner: Owner, _ context: some MacroExpansionContext) -> Result {
        let isBinding: Bool, nameAttribute: AttributeSyntax?, promptName: String?
        switch readAttributes(v, owner: owner, context) {
        case .done(let result): return result
        case .prop(let binding, let attribute, let name): (isBinding, nameAttribute, promptName) = (binding, attribute, name)
        }
        // `private(set)` keeps the getter visible: still a prop.
        let isPrivate = v.modifiers.contains { ["private", "fileprivate"].contains($0.name.text) && $0.detail == nil }
        let isLet = v.bindingSpecifier.text == "let"
        var out: [PropModel] = []
        let doc = Docs.summary(v.leadingTrivia)
        // `var a, b: String`: Swift gives `a` the type written after `b`; the macro reads each
        // name's own type, so ask for one prop per declaration.
        if v.bindings.count > 1,
           let untyped = v.bindings.dropLast().first(where: { $0.typeAnnotation == nil && $0.initializer == nil && $0.accessorBlock == nil }) {
            context.error("declare one prop per `var` (`var \(untyped.pattern.trimmedDescription): T` on its own line): each prop's type is written after its name",
                          at: untyped.pattern)
            return .failed
        }
        for binding in v.bindings {
            switch readBinding(binding, owner: owner, isBinding: isBinding, nameAttribute: nameAttribute, promptName: promptName,
                               isPrivate: isPrivate, isLet: isLet, doc: doc, context) {
            case .prop(let prop): out.append(prop)
            case .skip: continue
            case .failed: return .failed
            }
        }
        return out.isEmpty ? .skip : .props(out)
    }

    /// What a property's attributes make it: a prop (two-way or not, with its `@OpenUIName`), or
    /// not one (`.done`).
    private enum AttributeRead {
        case prop(isBinding: Bool, nameAttribute: AttributeSyntax?, promptName: String?)
        case done(Result)
    }

    /// The attribute and wrapper checks of `read`.
    private static func readAttributes(_ v: VariableDeclSyntax, owner: Owner, _ context: some MacroExpansionContext) -> AttributeRead {
        let modifiers = v.modifiers.map(\.name.text)
        if modifiers.contains(where: { ["static", "class", "lazy"].contains($0) }) { return .done(.skip) }
        let attributes = v.attributes.compactMap { $0.as(AttributeSyntax.self) }
        let nameAttribute = v.attributes.named("OpenUIName")
        // A computed property is never a prop, whatever its attributes (`@ViewBuilder var header:
        // some View { ... }`); `@OpenUIName` on one is still reported per binding.
        if v.bindings.allSatisfy(isComputed), nameAttribute == nil {
            return .done(.skip)
        }
        if let swiftUIBinding = v.attributes.named("Binding", module: "SwiftUI") {
            context.diagnose(replaceAttribute(swiftUIBinding, with: "OpenUIBinding",
                                              "a two-way prop is `@OpenUIBinding var` (it carries the model's `$variable` or literal), not `@Binding`"))
            return .done(.failed)
        }
        if let builder = v.attributes.named("ViewBuilder", module: "SwiftUI") {
            context.error(
                "a component's children are `var content: OpenUIChildren` (any components), not @ViewBuilder content: use OpenUIChildren", at: builder)
            return .done(.failed)
        }
        let isBinding = v.attributes.named("OpenUIBinding") != nil
        let other = attributes.filter { !$0.isNamed("OpenUIBinding") && !$0.isNamed("OpenUIName") }.map { $0.attributeName.trimmedDescription }
        var promptName: String?
        if let nameAttribute {
            guard let text = promptNameArgument(nameAttribute) else {
                context.error(nameMessage, at: nameAttribute)
                return .done(.failed)
            }
            if !other.isEmpty {
                context.error("@OpenUIName names a prop; a wrapped property (@\(other[0])) is the view's own state, not a prop", at: nameAttribute)
                return .done(.failed)
            }
            if v.bindings.count != 1 {
                context.error("@OpenUIName names one prop: declare one property per line", at: nameAttribute)
                return .done(.failed)
            }
            promptName = text
        }
        if !other.isEmpty {
            // @State, @Environment, @FocusState, ...: the view's own state, not set by the model.
            // A wrapper that needs a value but has none (`@ObservedObject var store: CartStore`)
            // cannot be filled: the component is built from the model's props alone.
            if let wrapper = attributes.first(where: { valueWrappers.contains(baseName($0)) }), wrapper.arguments == nil,
               let empty = v.bindings.first(where: { $0.initializer == nil && !isComputed($0) }) {
                let name = empty.pattern.trimmedDescription
                let type = empty.typeAnnotation?.type.trimmedDescription ?? "Model"
                let fix = ["State", "GestureState", "ScaledMetric"].contains(baseName(wrapper))
                    ? "give it an initial value"
                    : "read it from the environment (`@Environment(\(type).self)`, `@EnvironmentObject`) or give it a value"
                context.error(
                    "`\(name)` is @\(baseName(wrapper)) with no value, and \(owner.noun) is built from the model's props alone, "
                    + "so nothing passes it in: \(fix)", at: empty.pattern)
                return .done(.failed)
            }
            return .done(.skip)
        }
        return .prop(isBinding: isBinding, nameAttribute: nameAttribute, promptName: promptName)
    }

    /// What one binding of a declaration is: a prop, not a prop (`.skip`), or an error was reported.
    private enum BindingRead {
        case prop(PropModel)
        case skip
        case failed
    }

    /// The per-binding checks of `read`.
    private static func readBinding(_ binding: PatternBindingSyntax, owner: Owner, isBinding: Bool, nameAttribute: AttributeSyntax?,
                                    promptName: String?, isPrivate: Bool, isLet: Bool, doc: String,
                                    _ context: some MacroExpansionContext) -> BindingRead {
        guard let id = binding.pattern.as(IdentifierPatternSyntax.self) else {
            context.error("declare one prop per name (`var a: Int`), not a tuple pattern", at: binding.pattern)
            return .failed
        }
        // `default` written with backticks is the prop "default"; generated code keeps the backticks.
        let identifier = id.identifier.text
        let label = identifier.filter { $0 != "`" }
        let name = promptName ?? label
        if isComputed(binding) {
            if let nameAttribute {
                context.error("@OpenUIName names a stored property; `\(label)` is computed, so it is not a prop", at: nameAttribute)
                return .failed
            }
            return .skip
        }
        if isPrivate {
            if isBinding || nameAttribute != nil {
                context.error("a prop cannot be private: remove `private` from `\(name)`", at: binding.pattern)
                return .failed
            }
            if binding.initializer == nil {
                context.error(
                    "`\(name)` is private, so it is not a prop: give it an initial value (or make it internal to let the model set it)", at: binding.pattern)
                return .failed
            }
            return .skip
        }
        // A constant (`let spacing = 8.0`): the view's own, never set by the model.
        if isLet && binding.initializer != nil {
            if let nameAttribute {
                context.error("@OpenUIName names a prop; `let \(label)` has a value, so it is a constant: write `var` to let the model set it", at: nameAttribute)
                return .failed
            }
            return .skip
        }
        guard let typeSyntax = binding.typeAnnotation?.type else {
            let fix = binding.initializer.flatMap { literalType($0.value) }
            var fixIts: [FixIt] = []
            if let fix {
                let annotated = binding.with(\.pattern, binding.pattern.trimmed)
                    .with(\.typeAnnotation, TypeAnnotationSyntax(colon: .colonToken(trailingTrivia: .space),
                                                                 type: TypeSyntax(IdentifierTypeSyntax(name: .identifier(fix)))))
                    .with(\.initializer, binding.initializer.map { $0.with(\.equal, .equalToken(leadingTrivia: .space, trailingTrivia: .space)) })
                fixIts.append(FixIt(message: OpenUIFixIt("add the type `\(fix)`"),
                                    changes: [.replace(oldNode: Syntax(binding), newNode: Syntax(annotated))]))
            }
            context.diagnose(Diagnostic(node: binding.pattern, message: OpenUIDiagnostic.error(
                "write the type of prop `\(name)`\(fix.map { " (`var \(name): \($0) = ...`)" } ?? ""): the model's schema is made from it"),
                fixIts: fixIts))
            return .failed
        }
        if isBinding && owner != .component {
            context.error("`\(name)`: \(owner.noun) has no state of its own, so it cannot hold an @OpenUIBinding", at: binding.pattern)
            return .failed
        }
        let classified = TypeReader.classify(typeSyntax)
        if owner == .object || owner == .call, case .value(let valueType, _) = classified,
           ["OpenUIChildren", "OpenUIChild", "OpenUI.OpenUIChildren", "OpenUI.OpenUIChild"].contains(valueType) {
            let fix = owner == .object
                ? "use a component type (`[FlightCard]`) or a union, or make it a named model (`@OpenUIModel struct`), which may hold children"
                : "use a component type (`[FlightCard]`) or a union"
            context.error("`\(name)`: \(owner.noun) cannot hold any children; \(fix)", at: typeSyntax)
            return .failed
        }
        switch classified {
        case .unsupported(let message):
            context.error("`\(name)`: \(message). " + TypeReader.supportedList, at: typeSyntax)
            return .failed
        case .tuple:
            context.error("`\(name)`: " + TypeReader.tupleMessage, at: typeSyntax)
            return .failed
        case .closure:
            context.error(owner.closureMessage(name), at: typeSyntax)
            return .failed
        case .value(let valueType, let optional):
            var defaultExpression = binding.initializer?.value.trimmedDescription
            if binding.initializer?.value.is(NilLiteralExprSyntax.self) == true { defaultExpression = nil }
            // The default is copied into the spec, a `nonisolated static let` built once per process:
            // only a constant written out compiles there in every isolation mode and gives the same
            // spec every time.
            if let initial = binding.initializer?.value, !isConstant(initial) {
                context.error(
                    "`\(name)`: the default `\(initial.trimmedDescription)` is copied into the spec the model reads, so it must be a "
                    + "constant written out: a literal (`8`, `\"Go\"`, `true`), an implicit member (`.large`) or an array of them; "
                    + "write the value itself (`= 8`, not `= Self.defaultSpacing`), and not a value made at run time (`UUID()`)", at: initial)
                return .failed
            }
            // A binding is optional for the model only when its value type is optional (as on
            // Android, where the type is nullable): an initial value alone does not make it so.
            if isBinding, !optional, let initial = defaultExpression {
                context.error(
                    "`\(name)`: an @OpenUIBinding is optional for the model only when its type is optional; "
                    + "write `@OpenUIBinding var \(label): \(valueType)? = \(initial)`, or drop `= \(initial)` to make it required", at: typeSyntax)
                return .failed
            }
            return .prop(PropModel(name: name, label: label, identifier: identifier, nameAttribute: nameAttribute.map(Syntax.init), node: Syntax(binding.pattern),
                                   kind: isBinding ? .binding : .value,
                                   valueType: isBinding && optional ? valueType + "?" : valueType,
                                   isOptional: optional, defaultExpression: defaultExpression, doc: doc,
                                   declaredType: typeSyntax.trimmedDescription))
        }
    }

    /// A default the macro can copy into the spec: a literal (a string without interpolation, a
    /// signed number), an implicit member (`.large`, `.fixed(8)` with constant arguments), or an
    /// array or dictionary of them.
    static func isConstant(_ e: ExprSyntax) -> Bool {
        if e.is(IntegerLiteralExprSyntax.self) || e.is(FloatLiteralExprSyntax.self) || e.is(BooleanLiteralExprSyntax.self)
            || e.is(NilLiteralExprSyntax.self) { return true }
        if let s = e.as(StringLiteralExprSyntax.self) { return s.segments.allSatisfy { $0.is(StringSegmentSyntax.self) } }
        if let p = e.as(PrefixOperatorExprSyntax.self) {
            return p.operator.text == "-" && (p.expression.is(IntegerLiteralExprSyntax.self) || p.expression.is(FloatLiteralExprSyntax.self))
        }
        if let m = e.as(MemberAccessExprSyntax.self) { return m.base == nil }
        if let c = e.as(FunctionCallExprSyntax.self) {
            guard let m = c.calledExpression.as(MemberAccessExprSyntax.self), m.base == nil, c.trailingClosure == nil else { return false }
            return c.arguments.allSatisfy { isConstant($0.expression) }
        }
        if let a = e.as(ArrayExprSyntax.self) { return a.elements.allSatisfy { isConstant($0.expression) } }
        if let d = e.as(DictionaryExprSyntax.self) {
            guard case .elements(let list) = d.content else { return true }
            return list.allSatisfy { isConstant($0.key) && isConstant($0.value) }
        }
        return false
    }

    /// The text of `@OpenUIName("name")`: a string literal without interpolation that is a prop
    /// name (an identifier: a letter or _, then letters, digits or _).
    static func promptNameArgument(_ attribute: AttributeSyntax) -> String? {
        guard let args = attribute.arguments?.as(LabeledExprListSyntax.self), args.count == 1, let only = args.first,
              only.label == nil, let text = only.expression.as(StringLiteralExprSyntax.self)?.plainText,
              isPropName(text) else { return nil }
        return text
    }

    /// An identifier in ASCII: a letter or _, then letters, digits or _.
    static func isPropName(_ text: String) -> Bool {
        guard let first = text.unicodeScalars.first else { return false }
        func letter(_ c: Unicode.Scalar) -> Bool { ("a"..."z").contains(c) || ("A"..."Z").contains(c) || c == "_" }
        return letter(first) && text.unicodeScalars.allSatisfy { letter($0) || ("0"..."9").contains($0) }
    }

    /// Reports a prompt name two props share (`@OpenUIName("body")` next to a `body` prop); true
    /// when every name is unique.
    static func checkUniqueNames(_ props: [PropModel], _ context: some MacroExpansionContext) -> Bool {
        var seen = Set<String>()
        for p in props where !seen.insert(p.name).inserted {
            context.error("two props are named `\(p.name)`: each prop needs its own name", at: p.nameAttribute ?? p.node)
            return false
        }
        return true
    }

    /// `{ get ... }`, `{ ... }` (a getter): computed. `{ willSet/didSet }`: stored.
    static func isComputed(_ binding: PatternBindingSyntax) -> Bool {
        guard let block = binding.accessorBlock else { return false }
        switch block.accessors {
        case .getter: return true
        case .accessors(let list):
            return list.contains { !["willSet", "didSet"].contains($0.accessorSpecifier.text) }
        }
    }

    /// The type of a literal initial value, for the "add the type" fix-it.
    static func literalType(_ expr: ExprSyntax) -> String? {
        if expr.is(IntegerLiteralExprSyntax.self) { return "Int" }
        if expr.is(FloatLiteralExprSyntax.self) { return "Double" }
        if expr.is(BooleanLiteralExprSyntax.self) { return "Bool" }
        if expr.is(StringLiteralExprSyntax.self) { return "String" }
        if let prefix = expr.as(PrefixOperatorExprSyntax.self), prefix.operator.text == "-" { return literalType(prefix.expression) }
        return nil
    }
}

/// The members a macro adds that a declaration in the type could also declare: one of the same name
/// gives Swift's "invalid redeclaration" inside the expansion, so the macro reports it on the
/// declaration instead. A static member and an instance member may share a name; the generated
/// functions (`openUIMake`, `_openUIDecode`) take parameters, so a property never collides with them.
enum GeneratedMembers {
    struct Member {
        enum Kind { case staticProperty, property, type }
        let name: String
        let kind: Kind
    }

    static let component: [Member] = [.init(name: "openUIComponent", kind: .staticProperty),
                                      .init(name: "openUIComponentName", kind: .staticProperty),
                                      .init(name: "_openUIOwner", kind: .property)]
    static let model: [Member] = [.init(name: "openUIComponent", kind: .staticProperty),
                                  .init(name: "openUIComponentName", kind: .staticProperty)]
    static let object: [Member] = [.init(name: "openUIPropType", kind: .staticProperty), .init(name: "openUIValue", kind: .property)]
    static let union: [Member] = [.init(name: "openUIPropType", kind: .staticProperty), .init(name: "openUIEmpty", kind: .staticProperty),
                                  .init(name: "openUIValue", kind: .property)]
    static let choice: [Member] = [.init(name: "openUITypeName", kind: .staticProperty)]
    static let action: [Member] = [.init(name: "openUIAction", kind: .staticProperty)]
    static let function: [Member] = [.init(name: "openUIFunction", kind: .staticProperty)]
    static let tool: [Member] = [.init(name: "openUITool", kind: .staticProperty), .init(name: "OpenUIResult", kind: .type)]

    /// Reports the first declaration in `members` that one of `generated` would redeclare (`macro`
    /// names the macro in the message); true when there is none.
    static func check(_ members: MemberBlockSyntax, _ generated: [Member], macro: String,
                      _ context: some MacroExpansionContext) -> Bool {
        for member in members.members {
            if let v = member.decl.as(VariableDeclSyntax.self) {
                let isStatic = v.modifiers.contains { ["static", "class"].contains($0.name.text) }
                // A wrapped property (`@State var x`, `@OpenUIBinding var x`) also declares `_x`.
                let wrapper = v.attributes.compactMap { $0.as(AttributeSyntax.self) }.first { !$0.isNamed("OpenUIName") }.map(PropReader.baseName)
                for binding in v.bindings {
                    guard let id = binding.pattern.as(IdentifierPatternSyntax.self) else { continue }
                    let name = id.identifier.text.filter { $0 != "`" }
                    for g in generated {
                        switch g.kind {
                        case .staticProperty where isStatic && g.name == name, .property where !isStatic && g.name == name:
                            context.error("`\(name)` is reserved by \(macro); rename the property", at: binding.pattern)
                            return false
                        case .property where !isStatic && g.name == "_" + name:
                            guard let wrapper else { continue }
                            context.error("`@\(wrapper) var \(name)` stores its value as `\(g.name)`, which is reserved by "
                                          + "\(macro); rename the property", at: binding.pattern)
                            return false
                        default:
                            continue
                        }
                    }
                }
            }
            let typeName = member.decl.as(TypeAliasDeclSyntax.self)?.name ?? member.decl.as(StructDeclSyntax.self)?.name
                ?? member.decl.as(EnumDeclSyntax.self)?.name ?? member.decl.as(ClassDeclSyntax.self)?.name
            if let typeName, generated.contains(where: { $0.kind == .type && $0.name == typeName.text }) {
                let hint = macro == "@OpenUITool" ? " (the result type is `@OpenUITool(returns: T.self)`)" : ""
                context.error("`\(typeName.text)` is reserved by \(macro)\(hint); rename the type", at: typeName)
                return false
            }
        }
        return true
    }
}

/// What a property's type is, as far as the syntax tells.
enum TypeReader {
    enum Classified {
        /// A value type (`valueType` without one optional level).
        case value(valueType: String, optional: Bool)
        case closure
        /// A tuple, anywhere in the type (`(key: String, label: String?)`, `[(Int, Int)]`): not a prop type.
        case tuple
        case unsupported(String)
    }

    static let supportedList = "OpenUI props support String, Bool, Int, Double, Float, CGFloat, String and Int enums (OpenUIChoice), "
        + "OpenUIValue, optionals, arrays and [String: T] records of these, @OpenUIComponent views, @OpenUIModel types "
        + "(named models, inline objects and unions), OpenUIChildren, OpenUIChild, OpenUIActionPlan? and @OpenUIBinding"

    /// Why a tuple is not a prop type (after "`name`: ").
    static let tupleMessage = "use an @OpenUIModel(.inline) struct (tuples cannot be Equatable, so views holding them re-render on every streamed token)"

    /// Types that look reasonable but cannot be props, with what to use instead.
    static let replacements: [String: String] = [
        "Date": "`Date` is not supported — use String (an ISO date the view parses)",
        "URL": "`URL` is not supported — use String (and check the scheme before opening it)",
        "UUID": "`UUID` is not supported — use String",
        "Data": "`Data` is not supported — use String",
        "Decimal": "`Decimal` is not supported — use Double",
        "Character": "`Character` is not supported — use String",
        "Substring": "`Substring` is not supported — use String",
        "Color": "`Color` is not supported — use a String enum of colour names (OpenUIChoice) and map it to colours (your own enum named `Color` reads as SwiftUI's: rename it)",
        "Image": "`Image` is not supported — use String (an image URL or SF Symbol name)",
        "AnyView": "`AnyView` is not supported — use OpenUIChildren for child components",
        "Font": "`Font` is not supported — use a String enum of sizes (OpenUIChoice)",
        "Set": "`Set` is not supported — use an array",
        "Int8": "`Int8` is not supported — use Int", "Int16": "`Int16` is not supported — use Int",
        "Int32": "`Int32` is not supported — use Int", "Int64": "`Int64` is not supported — use Int",
        "UInt": "`UInt` is not supported — use Int", "UInt8": "`UInt8` is not supported — use Int",
        "UInt16": "`UInt16` is not supported — use Int", "UInt32": "`UInt32` is not supported — use Int",
        "UInt64": "`UInt64` is not supported — use Int",
        "Binding": "write `@OpenUIBinding var name: T` for a two-way prop, not a `Binding<T>` property",
        "OpenUIBinding": "write `@OpenUIBinding var name: T` for a two-way prop, not an `OpenUIBinding<T>` property",
        "OpenUIActionPlanValue": "an action prop is `OpenUIActionPlan?` (call it, or pass it to `@Environment(\\.openUITrigger)`)",
    ]

    static func classify(_ type: TypeSyntax) -> Classified {
        var t = type
        var optional = false
        if let o = t.as(OptionalTypeSyntax.self) {
            optional = true
            t = o.wrappedType
        } else if let o = t.as(ImplicitlyUnwrappedOptionalTypeSyntax.self) {
            optional = true
            t = o.wrappedType
        } else if let id = t.as(IdentifierTypeSyntax.self), id.name.text == "Optional",
                  let arg = id.genericArgumentClause?.arguments.first, id.genericArgumentClause?.arguments.count == 1,
                  let inner = genericArgumentType(arg) {
            optional = true
            t = inner
        }
        if functionType(t) != nil { return .closure }
        if containsTuple(t) { return .tuple }
        if let problem = unsupported(t) { return .unsupported(problem) }
        return .value(valueType: t.trimmedDescription, optional: optional)
    }

    /// The type of a generic argument (its syntax changed across swift-syntax versions).
    static func genericArgumentType(_ arg: GenericArgumentSyntax) -> TypeSyntax? {
        arg.argument.as(TypeSyntax.self)
    }

    /// A function type, through parentheses and attributes (`(@MainActor () -> Void)`).
    static func functionType(_ type: TypeSyntax) -> FunctionTypeSyntax? {
        if let fn = type.as(FunctionTypeSyntax.self) { return fn }
        if let attributed = type.as(AttributedTypeSyntax.self) { return functionType(attributed.baseType) }
        if let tuple = type.as(TupleTypeSyntax.self), tuple.elements.count == 1, let only = tuple.elements.first,
           only.firstName == nil {
            return functionType(only.type)
        }
        return nil
    }

    /// A tuple (two or more elements, a labelled one, or `()`) anywhere in the type; parentheses
    /// around one type are not a tuple.
    static func containsTuple(_ type: TypeSyntax) -> Bool {
        if let tuple = type.as(TupleTypeSyntax.self) {
            if tuple.elements.count == 1, let only = tuple.elements.first, only.firstName == nil { return containsTuple(only.type) }
            return true
        }
        if let array = type.as(ArrayTypeSyntax.self) { return containsTuple(array.element) }
        if let dict = type.as(DictionaryTypeSyntax.self) { return containsTuple(dict.key) || containsTuple(dict.value) }
        if let o = type.as(OptionalTypeSyntax.self) { return containsTuple(o.wrappedType) }
        if let o = type.as(ImplicitlyUnwrappedOptionalTypeSyntax.self) { return containsTuple(o.wrappedType) }
        if let id = type.as(IdentifierTypeSyntax.self) {
            return (id.genericArgumentClause?.arguments ?? []).contains { genericArgumentType($0).map(containsTuple) ?? false }
        }
        return false
    }

    /// Why the type cannot be a prop, for the types the syntax shows (nil: let the compiler check
    /// `OpenUIPropValue`).
    static func unsupported(_ type: TypeSyntax) -> String? {
        if type.is(SomeOrAnyTypeSyntax.self) { return "`\(type.trimmedDescription)` is not supported — use a concrete type" }
        if let tuple = type.as(TupleTypeSyntax.self), tuple.elements.count == 1, let only = tuple.elements.first,
           only.firstName == nil {
            return unsupported(only.type)
        }
        if type.is(MetatypeTypeSyntax.self) { return "a metatype is not supported" }
        if let array = type.as(ArrayTypeSyntax.self) { return unsupported(array.element) }
        if let dict = type.as(DictionaryTypeSyntax.self) {
            let key = dict.key.trimmedDescription
            if key != "String" { return "a dictionary needs String keys (`[String: \(dict.value.trimmedDescription)]`), not `\(key)`" }
            return unsupported(dict.value)
        }
        if let o = type.as(OptionalTypeSyntax.self) { return unsupported(o.wrappedType) }
        if let id = type.as(IdentifierTypeSyntax.self) {
            let name = id.name.text
            if let message = replacements[name] { return message }
            for arg in id.genericArgumentClause?.arguments ?? [] {
                if let inner = genericArgumentType(arg), let problem = unsupported(inner) { return problem }
            }
            return nil
        }
        if let member = type.as(MemberTypeSyntax.self) {
            let last = member.name.text
            let base = member.baseType.trimmedDescription
            if ["Foundation", "SwiftUI", "Swift"].contains(base), let message = replacements[last] { return message }
            return nil
        }
        return nil
    }
}

/// `///` and `/** */` comments: the summary paragraph (up to the first blank line or DocC field).
enum Docs {
    static func summary(_ trivia: Trivia) -> String {
        var lines: [String] = []
        for piece in trivia {
            switch piece {
            case .docLineComment(let text):
                lines.append(String(text.dropFirst(3)))
            case .docBlockComment(let text):
                var body = text.dropFirst(3)
                if body.hasSuffix("*/") { body = body.dropLast(2) }
                for line in body.split(separator: "\n", omittingEmptySubsequences: false) {
                    var l = line.drop { $0 == " " || $0 == "\t" }
                    if l.hasPrefix("*") { l = l.dropFirst() }
                    lines.append(String(l))
                }
            case .lineComment, .blockComment:
                // A plain comment between doc comments starts over (the doc is the last group).
                lines = []
            default:
                continue
            }
        }
        var summary: [String] = []
        for raw in lines {
            let line = raw.trimmingWhitespace
            if line.isEmpty {
                if summary.isEmpty { continue }
                break
            }
            if line.hasPrefix("- ") { break }
            summary.append(line)
        }
        return summary.joined(separator: " ")
    }
}

extension String {
    var trimmingWhitespace: String {
        var s = Substring(self)
        while let f = s.first, f == " " || f == "\t" { s = s.dropFirst() }
        while let l = s.last, l == " " || l == "\t" { s = s.dropLast() }
        return String(s)
    }
}

struct OpenUIDiagnostic: DiagnosticMessage {
    let message: String
    let severity: DiagnosticSeverity
    var diagnosticID: MessageID { MessageID(domain: "OpenUI", id: String(message.prefix(40))) }

    static func error(_ message: String) -> OpenUIDiagnostic { OpenUIDiagnostic(message: message, severity: .error) }
    static func warning(_ message: String) -> OpenUIDiagnostic { OpenUIDiagnostic(message: message, severity: .warning) }
}

extension AttributeSyntax {
    /// Whether this is `@name` or `@module.name` (`@OpenUIModel`, `@OpenUI.OpenUIModel`).
    func isNamed(_ name: String, module: String = "OpenUI") -> Bool {
        let written = attributeName.trimmedDescription
        return written == name || written == module + "." + name
    }
}

extension AttributeListSyntax {
    /// The attribute `@name` or `@module.name` in this list.
    func named(_ name: String, module: String = "OpenUI") -> AttributeSyntax? {
        lazy.compactMap { $0.as(AttributeSyntax.self) }.first { $0.isNamed(name, module: module) }
    }
}

extension MacroExpansionContext {
    /// Reports the error `message` at `node`.
    func error(_ message: String, at node: some SyntaxProtocol) {
        diagnose(Diagnostic(node: node, message: OpenUIDiagnostic.error(message)))
    }
}

struct OpenUIFixIt: FixItMessage {
    let message: String
    init(_ message: String) { self.message = message }
    var fixItID: MessageID { MessageID(domain: "OpenUI", id: message) }
}

// How Swift types map to prop types for typed components. One conformance per type; the macro
// only names the property's type (`OpenUIProp._typed(Int.self, ...)`, `context._read(Int.self, ...)`),
// so a type that does not conform is a compiler error at that property. The conformances are
// OpenUI's own (scalars, containers, OpenUIValue, children, rules), the macros' (`@OpenUIComponent`,
// `@OpenUIModel`) and `OpenUIChoice`'s; the underscored requirements are theirs. A conformance
// written by hand is not supported: a type of your own is an `@OpenUIModel` or an `OpenUIChoice`.
import SwiftUI

/// A Swift type a typed component's property can have: a built-in type, an `@OpenUIComponent`,
/// an `@OpenUIModel` or an `OpenUIChoice` enum. Do not conform a type of your own by hand: the
/// underscored requirements are for OpenUI and its macros and may change.
public protocol OpenUIPropValue {
    /// The prop's type in the library spec (the zod schema it stands for).
    static var openUIPropType: OpenUIPropType { get }
    /// Reads the prop from an element: nil when it is absent, null or another type.
    @MainActor static func _openUIRead(_ context: OpenUIComponentContext, _ prop: String) -> Self?
    /// Reads an array prop of this type (`[Self]`): nil when it is not an array.
    @MainActor static func _openUIReadArray(_ context: OpenUIComponentContext, _ prop: String) -> [Self]?
    /// One value inside a prop (an array item, an object field, a union case), with the components
    /// it holds resolved to the prop's children; nil for another type.
    @MainActor static func _openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> Self?
    /// One value (an array item, a record value, a binding's value); nil for another type.
    init?(_openUIValue: OpenUIValue)
    /// The value written to the spec (a default) and to a binding.
    var openUIValue: OpenUIValue { get }
}

extension OpenUIPropValue {
    @MainActor public static func _openUIRead(_ context: OpenUIComponentContext, _ prop: String) -> Self? {
        _openUIDecode(context.value(prop), in: OpenUIValueScope(context: context, path: prop))
    }
    @MainActor public static func _openUIReadArray(_ context: OpenUIComponentContext, _ prop: String) -> [Self]? {
        let scope = OpenUIValueScope(context: context, path: prop)
        return context.value(prop).arrayValue.map { decodeItems($0, in: scope) }
    }

    /// The items of an array as this type, components listed twice each their own child. A children
    /// list (`[OpenUIEntry]`, a union of one, any element type but `OpenUIValue`) is react-lang's
    /// renderNode: a nested array is its items in place; null and objects are not entries.
    @MainActor static func decodeItems(_ values: [OpenUIValue], in scope: OpenUIValueScope) -> [Self] {
        var items = values
        if Self.self != OpenUIValue.self, openUIPropType.isAny {
            items = []
            func add(_ v: OpenUIValue, _ depth: Int) {
                if let inner = v.arrayValue, depth < OpenUILimits.nestingLimit { inner.forEach { add($0, depth + 1) } } else { items.append(v) }
            }
            values.forEach { add($0, 0) }
        }
        return zip(items, scope.items(items)).compactMap { _openUIDecode($0, in: $1) }
    }
    @MainActor public static func _openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> Self? {
        Self(_openUIValue: value)
    }
}

/// Where a value inside a prop came from: the component whose prop is read and the path to the
/// value (`legs`, `place.city`). It resolves a component in the value to the prop's child, so a
/// typed child (`[FlightCard]`, a union of components) is built from that child's props.
@MainActor
public struct OpenUIValueScope {
    let context: OpenUIComponentContext?
    /// The prop and the path inside it, for reports (`stops[].days`).
    public let path: String
    /// Which listing of a component the value is, when its array lists the element more than once.
    var occurrence = 0

    init(context: OpenUIComponentContext?, path: String) { self.context = context; self.path = path }

    /// No component: values only (previews, function arguments, action params).
    public static var none: OpenUIValueScope { OpenUIValueScope(context: nil, path: "") }

    /// The scope of a field of an object at this path.
    func field(_ name: String) -> OpenUIValueScope { OpenUIValueScope(context: context, path: path + "." + name) }

    /// The scope of an item of an array at this path.
    var item: OpenUIValueScope { OpenUIValueScope(context: context, path: path + "[]") }

    /// The context of the child component `element` (a component the prop holds), nil when it is
    /// not one of this component's children (a value from state or a tool is data).
    public func context(of element: OpenUIElement) -> OpenUIComponentContext? {
        context?.childContext(of: element, prop: ChildKey.root(path), occurrence: occurrence)
    }

    /// The scopes of an array's items: a component listed again is its next listing (`[a, a]`).
    func items(_ values: [OpenUIValue]) -> [OpenUIValueScope] {
        var seen: [ObjectIdentifier: Int] = [:]
        return values.map { value in
            var scope = item
            if case .element(let e) = value.kind {
                scope.occurrence = seen[ObjectIdentifier(e), default: 0]
                seen[ObjectIdentifier(e)] = scope.occurrence + 1
            }
            return scope
        }
    }

    /// Reports a whole number written with a fraction (`2.6` for an Int prop, read as 3).
    func reportRounded(_ value: Double, to rounded: Int) {
        context?.reportRounded(prop: path, value: value, rounded: rounded)
    }

    /// The action plan of `plan`, run as a press of this component.
    func actionPlan(_ plan: OpenUIActionPlanValue) -> OpenUIActionPlan? {
        context?.actionPlan(plan, key: path)
    }
}

/// A prop type that can be an `@OpenUIBinding var`: it has an empty value to show before one is set.
public protocol OpenUIBindable: OpenUIPropValue {
    /// The value shown while the binding holds nothing of this type ("" , 0, false, nil, []).
    static var openUIEmpty: Self { get }
}

// MARK: Scalars

extension String: OpenUIBindable {
    public static var openUIPropType: OpenUIPropType { .string }
    /// A number or boolean the model gave a String prop reads as JavaScript `String(x)` (42 -> "42",
    /// 1e21 -> "1e+21", true -> "true"), as react draws it; the parser reports the mismatch.
    @MainActor public static func _openUIRead(_ context: OpenUIComponentContext, _ prop: String) -> String? {
        let v = context.value(prop)
        switch v.kind {
        case .number, .bool: return v.displayString
        default: return String(_openUIValue: v)
        }
    }
    public init?(_openUIValue v: OpenUIValue) {
        guard let s = v.stringValue else { return nil }
        self = s
    }
    public var openUIValue: OpenUIValue { .string(self) }
    public static var openUIEmpty: String { "" }
}

extension Double: OpenUIBindable {
    public static var openUIPropType: OpenUIPropType { .number }
    public init?(_openUIValue v: OpenUIValue) {
        guard let n = v.numberValue, n.isFinite else { return nil }
        self = n
    }
    public var openUIValue: OpenUIValue { .number(self) }
    public static var openUIEmpty: Double { 0 }
}

extension Float: OpenUIBindable {
    public static var openUIPropType: OpenUIPropType { .number }
    public init?(_openUIValue v: OpenUIValue) {
        guard let n = Double(_openUIValue: v) else { return nil }
        self = Float(n)
    }
    public var openUIValue: OpenUIValue { .number(Double(self)) }
    public static var openUIEmpty: Float { 0 }
}

extension CGFloat: OpenUIBindable {
    public static var openUIPropType: OpenUIPropType { .number }
    public init?(_openUIValue v: OpenUIValue) {
        guard let n = Double(_openUIValue: v) else { return nil }
        self = CGFloat(n)
    }
    public var openUIValue: OpenUIValue { .number(Double(self)) }
    public static var openUIEmpty: CGFloat { 0 }
}

/// A whole number: a number with a fraction is rounded (the model writes JSON numbers) and, in a
/// prop, reported as a `type-mismatch` warning.
extension Int: OpenUIBindable {
    public static var openUIPropType: OpenUIPropType { .number }
    public init?(_openUIValue v: OpenUIValue) {
        guard let n = Double(_openUIValue: v), abs(n) < 9.0e15 else { return nil }
        self = Int(n.rounded())
    }
    @MainActor public static func _openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> Int? {
        guard let n = Int(_openUIValue: value) else { return nil }
        if let raw = value.numberValue, raw != raw.rounded() { scope.reportRounded(raw, to: n) }
        return n
    }
    public var openUIValue: OpenUIValue { .number(Double(self)) }
    public static var openUIEmpty: Int { 0 }
}

extension Bool: OpenUIBindable {
    public static var openUIPropType: OpenUIPropType { .bool }
    public init?(_openUIValue v: OpenUIValue) {
        guard let b = v.boolValue else { return nil }
        self = b
    }
    public var openUIValue: OpenUIValue { .bool(self) }
    public static var openUIEmpty: Bool { false }
}

/// Any value (`z.any()`): data the component inspects itself.
extension OpenUIValue: OpenUIBindable {
    public static var openUIPropType: OpenUIPropType { .any }
    @MainActor public static func _openUIRead(_ context: OpenUIComponentContext, _ prop: String) -> OpenUIValue? {
        let v = context.value(prop)
        return v.isNull ? nil : v
    }
    public init?(_openUIValue v: OpenUIValue) { self = v }
    public var openUIValue: OpenUIValue { self }
    public static var openUIEmpty: OpenUIValue { .null }
}

/// The raw value types of a choice enum: `String` (`z.enum`, `"a" | "b"`) and `Int` (a union of
/// number literals, `1 | 2`).
public protocol OpenUIChoiceRawValue: Sendable {
    /// The prop type of an enum with these raw values, in case order.
    static func openUIChoiceType(_ values: [Self]) -> OpenUIPropType
    /// The wire value.
    var openUIChoiceValue: OpenUIValue { get }
    /// The raw value of a wire value (nil for another type; an Int needs a whole number).
    init?(openUIChoiceValue: OpenUIValue)
}

extension String: OpenUIChoiceRawValue {
    public static func openUIChoiceType(_ values: [String]) -> OpenUIPropType { .choice(values) }
    public var openUIChoiceValue: OpenUIValue { .string(self) }
    public init?(openUIChoiceValue v: OpenUIValue) { self.init(_openUIValue: v) }
}

extension Int: OpenUIChoiceRawValue {
    public static func openUIChoiceType(_ values: [Int]) -> OpenUIPropType {
        .union(values.map { .literal(.number(Double($0))) })
    }
    public var openUIChoiceValue: OpenUIValue { .number(Double(self)) }
    public init?(openUIChoiceValue v: OpenUIValue) {
        guard let n = v.numberValue, n == n.rounded(), abs(n) < 9.0e15 else { return nil }
        self = Int(n)
    }
}

/// A String or Int enum is a choice prop: `enum Tone: String, OpenUIChoice { case neutral, good }`
/// (`"neutral" | "good"`), `enum Stars: Int, OpenUIChoice { case one = 1, two }` (`1 | 2`). The
/// raw values are what the model writes, in case order.
/// `@OpenUIName("Size")` on the enum prints it as `Size` (it sets `openUITypeName`).
public protocol OpenUIChoice: OpenUIBindable, CaseIterable, RawRepresentable, SendableMetatype where RawValue: OpenUIChoiceRawValue {
    /// The name the prompt prints for the type (`@OpenUIName`); nil: its values inline.
    static var openUITypeName: String? { get }
}

extension OpenUIChoice {
    public static var openUITypeName: String? { nil }
    public static var openUIPropType: OpenUIPropType {
        let values = RawValue.openUIChoiceType(allCases.map(\.rawValue))
        return openUITypeName.map { .named($0, values) } ?? values
    }
    public init?(_openUIValue v: OpenUIValue) {
        guard let raw = RawValue(openUIChoiceValue: v) else { return nil }
        self.init(rawValue: raw)
    }
    public var openUIValue: OpenUIValue { rawValue.openUIChoiceValue }
    /// The first case.
    public static var openUIEmpty: Self {
        guard let first = allCases.first else { preconditionFailure("\(Self.self): an OpenUIChoice enum needs a case") }
        return first
    }
}

// MARK: Containers

/// Optional: the model may leave it out; nil until it arrives (and when it is null).
extension Optional: OpenUIPropValue where Wrapped: OpenUIPropValue {
    public static var openUIPropType: OpenUIPropType { Wrapped.openUIPropType }
    @MainActor public static func _openUIRead(_ context: OpenUIComponentContext, _ prop: String) -> Self? {
        Wrapped._openUIRead(context, prop).map { .some($0) }
    }
    @MainActor public static func _openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> Self? {
        if value.isNull { return .some(.none) }
        return Wrapped._openUIDecode(value, in: scope).map { .some($0) }
    }
    public init?(_openUIValue v: OpenUIValue) {
        if v.isNull { self = .none; return }
        guard let w = Wrapped(_openUIValue: v) else { return nil }
        self = .some(w)
    }
    public var openUIValue: OpenUIValue { self?.openUIValue ?? .null }
}

extension Optional: OpenUIBindable where Wrapped: OpenUIPropValue {
    public static var openUIEmpty: Self { .none }
}

/// An array (`z.array`). Items of another type are left out.
extension Array: OpenUIPropValue where Element: OpenUIPropValue {
    public static var openUIPropType: OpenUIPropType { .array(Element.openUIPropType) }
    @MainActor public static func _openUIRead(_ context: OpenUIComponentContext, _ prop: String) -> [Element]? {
        Element._openUIReadArray(context, prop)
    }
    @MainActor public static func _openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> [Element]? {
        guard let items = value.arrayValue else { return nil }
        return Element.decodeItems(items, in: scope)
    }
    public init?(_openUIValue v: OpenUIValue) {
        guard let items = v.arrayValue else { return nil }
        self = items.compactMap(Element.init(_openUIValue:))
    }
    public var openUIValue: OpenUIValue { .array(map(\.openUIValue)) }
}

extension Array: OpenUIBindable where Element: OpenUIPropValue {
    public static var openUIEmpty: [Element] { [] }
}

/// A record (`z.record(z.string(), value)`): string keys, values of one type.
extension Dictionary: OpenUIPropValue where Key == String, Value: OpenUIPropValue {
    public static var openUIPropType: OpenUIPropType { .record(Value.openUIPropType) }
    @MainActor public static func _openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> [String: Value]? {
        guard case .object(let o) = value.kind else { return nil }
        var out: [String: Value] = [:]
        for (key, item) in o.entries {
            guard let v = Value._openUIDecode(item, in: scope.field(key)) else { continue }
            out[key] = v
        }
        return out
    }
    public init?(_openUIValue v: OpenUIValue) {
        guard case .object(let o) = v.kind else { return nil }
        var out: [String: Value] = [:]
        for (key, value) in o.entries {
            guard let item = Value(_openUIValue: value) else { continue }
            out[key] = item
        }
        self = out
    }
    public var openUIValue: OpenUIValue {
        .record(sorted { $0.key < $1.key }.map { ($0.key, $0.value.openUIValue) })
    }
}

extension Dictionary: OpenUIBindable where Key == String, Value: OpenUIPropValue {
    public static var openUIEmpty: [String: Value] { [:] }
}

// MARK: Components and actions

/// Child components of any type, drawn in order (typed children: `var items: [ListItem]` with a part type).
extension OpenUIChildren: nonisolated OpenUIPropValue {
    public nonisolated static var openUIPropType: OpenUIPropType { .array(.any) }
    /// Children are elements of this component, never a plain value.
    public nonisolated init?(_openUIValue: OpenUIValue) { return nil }
    public nonisolated var openUIValue: OpenUIValue { .null }
    /// nil until the model writes the prop (so `OpenUIChildren?` is nil then); null reads as none.
    public static func _openUIRead(_ context: OpenUIComponentContext, _ prop: String) -> OpenUIChildren? {
        context.has(prop) ? context.children(prop) : nil
    }
    /// A union case (`string | any[]`): the list is the prop's (or an object field's) children.
    /// Not inside an array item (a list there has no path of its own).
    public static func _openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> OpenUIChildren? {
        guard value.arrayValue != nil, let context = scope.context, !scope.path.contains("[]") else { return nil }
        return context.children(at: scope.path)
    }
}

/// One entry of a children list as a prop value (`any`): a component or a scalar. The case of a
/// one-case union that names a children type (lang-core `tagSchemaId(z.any(), "Node")`):
/// `@OpenUIName("Node") @OpenUIModel enum Node { case entry(OpenUIEntry) }` prints `Node`, and
/// `var children: [Node]` prints `Node[]`.
extension OpenUIEntry: nonisolated OpenUIPropValue {
    public nonisolated static var openUIPropType: OpenUIPropType { .any }
    /// A scalar (a component is an element of the component, never a plain value).
    public nonisolated init?(_openUIValue v: OpenUIValue) {
        switch v.kind {
        case .string, .number, .bool: self = .scalar(v)
        default: return nil
        }
    }
    public nonisolated var openUIValue: OpenUIValue {
        if case .scalar(let v) = self { return v }
        return .null
    }
    public static func _openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> OpenUIEntry? {
        guard case .element(let element) = value.kind else { return OpenUIEntry(_openUIValue: value) }
        guard let context = scope.context(of: element) else { return nil }
        return .child(OpenUIChild(node: context.node, session: context.session))
    }
}

/// One child component of any type.
extension OpenUIChild: nonisolated OpenUIPropValue {
    public nonisolated static var openUIPropType: OpenUIPropType { .any }
    /// A child is an element of this component, never a plain value.
    public nonisolated init?(_openUIValue: OpenUIValue) { return nil }
    public nonisolated var openUIValue: OpenUIValue { .null }
    public static func _openUIRead(_ context: OpenUIComponentContext, _ prop: String) -> OpenUIChild? {
        context.child(prop)
    }
}

/// A form field's validation rules (react-ui `rulesSchema`): declare `var rules: OpenUIRules?` in
/// a form field component and the form checks them on submit.
public struct OpenUIRules: OpenUIPropValue, Sendable, Equatable {
    public var required: Bool?
    public var email: Bool?
    public var url: Bool?
    public var numeric: Bool?
    public var min: Double?
    public var max: Double?
    public var minLength: Double?
    public var maxLength: Double?
    public var pattern: String?

    public init(required: Bool? = nil, email: Bool? = nil, url: Bool? = nil, numeric: Bool? = nil, min: Double? = nil,
                max: Double? = nil, minLength: Double? = nil, maxLength: Double? = nil, pattern: String? = nil) {
        self.required = required; self.email = email; self.url = url; self.numeric = numeric; self.min = min
        self.max = max; self.minLength = minLength; self.maxLength = maxLength; self.pattern = pattern
    }

    public static var openUIPropType: OpenUIPropType {
        let fields: [(String, OpenUIPropType)] = [("required", .bool), ("email", .bool), ("url", .bool), ("numeric", .bool),
                                                  ("min", .number), ("max", .number), ("minLength", .number),
                                                  ("maxLength", .number), ("pattern", .string)]
        return .object(fields.map { OpenUIProp($0.0, $0.1) })
    }
    public init?(_openUIValue v: OpenUIValue) {
        guard case .object = v.kind else { return nil }
        required = v[key: "required"]?.boolValue; email = v[key: "email"]?.boolValue; url = v[key: "url"]?.boolValue
        numeric = v[key: "numeric"]?.boolValue; min = v[key: "min"]?.numberValue; max = v[key: "max"]?.numberValue
        minLength = v[key: "minLength"]?.numberValue; maxLength = v[key: "maxLength"]?.numberValue
        pattern = v[key: "pattern"]?.stringValue
    }
    public var openUIValue: OpenUIValue {
        var pairs: [(String, OpenUIValue)] = []
        for (key, value) in [("required", required), ("email", email), ("url", url), ("numeric", numeric)] {
            if let value { pairs.append((key, .bool(value))) }
        }
        for (key, value) in [("min", min), ("max", max), ("minLength", minLength), ("maxLength", maxLength)] {
            if let value { pairs.append((key, .number(value))) }
        }
        if let pattern { pairs.append(("pattern", .string(pattern))) }
        return .record(pairs)
    }
}

// MARK: What the macro expands to

extension OpenUIProp {
    /// The prop of a typed component's property (what `@OpenUIComponent` writes for each one).
    /// - `required`: the property is not optional and has no initial value.
    /// - `default`: the property's initial value (written to the spec, used when the model leaves
    ///   the prop out).
    /// - `of`: the component names a child prop accepts (nil: any).
    @_documentation(visibility: internal)
    public static func _typed<T: OpenUIPropValue>(_ type: T.Type, _ name: String, required: Bool = false, default value: T? = nil,
                                                 bindable: Bool = false, of types: [String]? = nil,
                                                 description: String? = nil) -> OpenUIProp {
        var propType = T.openUIPropType
        if let types {
            switch propType {
            case .array: propType = .array(.component(types))
            default: propType = .component(types)
            }
        }
        let defaultValue = value.map(\.openUIValue).flatMap { $0.isNull ? nil : $0 }
        return OpenUIProp(name, propType, required: required && defaultValue == nil, default: defaultValue, bindable: bindable,
                          description: description)
    }
}

extension OpenUIComponentContext {
    /// A typed prop: nil when the model has not written it, wrote null, or wrote a value of
    /// another type (the parser reports mistyped literals).
    @_documentation(visibility: internal)
    public func _read<T: OpenUIPropValue>(_ type: T.Type, _ prop: String) -> T? {
        T._openUIRead(self, prop)
    }

    /// The label of an action plan's press: the first non-empty `@ToAssistant` message of `plan`,
    /// else the component's name.
    func pressLabel(_ plan: OpenUIActionPlanValue) -> String {
        for case .continueConversation(let message, _) in plan.steps where !message.string.isEmpty { return message.string }
        return typeName
    }

    /// Reports an Int prop written with a fraction: a `type-mismatch` warning (the value is rounded).
    func reportRounded(prop: String, value: Double, rounded: Int) {
        reports?.add(OpenUIError(source: .runtime, code: .typeMismatch,
                                 message: "\(node.typeName).\(prop) expects a whole number but got \(OpenUIValue.number(value).jsonString); it is rounded to \(rounded)",
                                 component: node.typeName, path: prop,
                                 hint: "Pass a whole number to \(node.typeName).\(prop)", severity: .warning))
    }
}

/// The fields of an object value inside a prop, read by an object type's expansion (components in
/// it resolve to the prop's children).
@MainActor
@_documentation(visibility: internal)
public struct OpenUIObjectFields {
    let value: OpenUIValue
    let scope: OpenUIValueScope

    /// nil when `value` is not an object.
    public init?(_ value: OpenUIValue, in scope: OpenUIValueScope) {
        guard case .object = value.kind else { return nil }
        self.value = value; self.scope = scope
    }

    /// The field `name` as `T`: nil when absent, null or another type.
    public func read<T: OpenUIPropValue>(_ type: T.Type, _ name: String) -> T? {
        guard let v = value[key: name], !v.isNull else { return nil }
        return T._openUIDecode(v, in: scope.field(name))
    }
}

/// The fields of a plain object value (a binding's value, a default; the params of a function,
/// action or tool call), read by the expansions, and the object a value is written as.
@_documentation(visibility: internal)
public struct OpenUIObjectValues: Sendable {
    let value: OpenUIValue

    /// nil when `value` is not an object.
    public init?(_ value: OpenUIValue) {
        guard case .object = value.kind else { return nil }
        self.value = value
    }

    /// Any value; a field of a value that is not an object reads as nil.
    public init(value: OpenUIValue) { self.value = value }

    /// The field `name` as `T`: nil when absent, null or another type.
    public func read<T: OpenUIPropValue>(_ type: T.Type, _ name: String) -> T? {
        guard let v = value[key: name], !v.isNull else { return nil }
        return T(_openUIValue: v)
    }

    /// An object of these fields in order; null fields are left out (zod's optional fields).
    public static func record(_ pairs: [(String, OpenUIValue)]) -> OpenUIValue {
        .record(pairs.filter { !$0.1.isNull })
    }
}

/// Helpers the typed layer shares.
enum OpenUITyped {
    /// The signature text of a type (`number`, `"a" | "b"`, `Series[]`).
    static func typeText(_ type: OpenUIPropType) -> String { LibrarySpec.typeText(type) }
}

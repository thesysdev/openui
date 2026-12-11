// react-lang defineComponent's `props` (a zod object): one declaration per positional argument, in
// order. The library spec (JSON Schema `$defs` and the prompt signature) is generated from these
// (Lang/LibrarySpec.swift), so the order here is the order the model writes arguments in.

/// One prop of a component, in positional order. What the macros expand to; not for apps.
@_documentation(visibility: internal)
public struct OpenUIProp: Sendable {
    let name: String
    let type: OpenUIPropType
    /// The model must pass it. A prop with a `default` is optional for the model and required in
    /// the schema (zod `.default()`).
    let isRequired: Bool
    let defaultValue: OpenUIValue?
    /// Accepts a `$variable` as a two-way binding (react-lang `reactive()`).
    let isBindable: Bool
    /// What the model is told about this prop (zod `.describe()`): JSON Schema `description` in
    /// the library spec. Keep it short: it is sent with every prompt.
    let description: String?

    init(_ name: String, _ type: OpenUIPropType, required: Bool = false, default defaultValue: OpenUIValue? = nil,
                bindable: Bool = false, description: String? = nil) {
        self.name = name; self.type = type; self.isRequired = required; self.defaultValue = defaultValue
        self.isBindable = bindable
        self.description = description.flatMap { $0.isEmpty ? nil : $0 }
    }

    /// Optional for the model (`name?:` in the signature): not required, or with a default (zod
    /// `.optional()` and `.default()`).
    var isOptionalInSignature: Bool { !isRequired || defaultValue != nil }
}

/// The type of a prop (the zod schema it stands for).
public indirect enum OpenUIPropType: Sendable {
    case string, number, bool, action, any
    case choice([String])
    /// A component of one of these types.
    case component([String])
    case array(OpenUIPropType)
    case object([OpenUIProp])
    case union([OpenUIPropType])
    /// `z.record(z.string(), value)`: string keys, values of this type (signature
    /// `Record<string, V>`).
    case record(OpenUIPropType)
    /// `z.literal(value)`: one exact value (an Int enum's case is a union of these: `1 | 2`).
    case literal(OpenUIValue)
    /// A type with a prompt name (lang-core `tagSchemaId(schema, name)`, `@OpenUIName("Color")`):
    /// the prompt prints the name, the spec holds the type once in `$defs` under it.
    case named(String, OpenUIPropType)

    /// A union of `types` with the cases of any union among them in its place (lang-core prints a
    /// union of unions as one: `A | B | C`), in order. A named union keeps its name. One type is
    /// that type (a one-case enum wraps a type, as a named children type `Node` wraps any child).
    public static func union(flattening types: [OpenUIPropType]) -> OpenUIPropType {
        let flat = types.flatMap { type -> [OpenUIPropType] in
            if case .union(let inner) = type, case .union(let flat) = union(flattening: inner) { return flat }
            return [type]
        }
        return flat.count == 1 ? flat[0] : .union(flat)
    }

    /// Components can occur in a value of this type (a ref, or arrays, unions and object fields
    /// of refs). `any` is data here.
    var holdsComponents: Bool {
        switch self {
        case .component: return true
        case .string, .number, .bool, .action, .any, .choice, .record, .literal: return false
        case .array(let item): return item.holdsComponents
        case .union(let types): return types.contains { $0.holdsComponents }
        case .object(let fields): return fields.contains { $0.type.holdsComponents }
        case .named(_, let inner): return inner.holdsComponents
        }
    }

    /// The components a value of this type can be, or an item of it (refs, through arrays, unions
    /// and names; not object fields).
    var slotComponents: [String] {
        switch self {
        case .component(let names): return names
        case .array(let item): return item.slotComponents
        case .union(let types): return types.flatMap(\.slotComponents)
        case .named(_, let inner): return inner.slotComponents
        default: return []
        }
    }

    /// An array can be a value of this type (an array, `any`, or a union with one of them).
    var takesArray: Bool {
        switch self {
        case .array, .any: return true
        case .union(let types): return types.contains { $0.takesArray }
        case .named(_, let inner): return inner.takesArray
        default: return false
        }
    }

    /// The type a name stands for (the type itself when it has no name).
    var unnamed: OpenUIPropType {
        if case .named(_, let inner) = self { return inner.unnamed }
        return self
    }

    /// An `any` part can occur in a value of this type (through arrays, unions, object fields
    /// and records). A top-level `any` is one too; callers that already walk it say so.
    var containsAny: Bool {
        switch self {
        case .any: return true
        case .array(let item): return item.containsAny
        case .object(let fields): return fields.contains { $0.type.containsAny }
        case .union(let types): return types.contains { $0.containsAny }
        case .record(let value): return value.containsAny
        case .named(_, let inner): return inner.containsAny
        default: return false
        }
    }

    /// `any` (`OpenUIValue`), named or not.
    var isAny: Bool {
        switch self {
        case .any: return true
        case .named(_, let inner): return inner.isAny
        default: return false
        }
    }
}

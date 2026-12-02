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
    /// A cap the renderer applies before the view sees the value (a `size-limit` error reports it).
    /// A field of an object prop (or of an array's objects) may declare one too: it is applied to
    /// that field wherever it occurs.
    let limit: OpenUIPropLimit?
    /// zod `.min(n)` on an array: `"minItems": n` in the schema. The schema states it for the
    /// model; the runtime keeps shorter arrays (lang-core does not check it either).
    let minItems: Int?
    /// What the model is told about this prop (zod `.describe()`): JSON Schema `description` in
    /// the library spec. Keep it short: it is sent with every prompt.
    let description: String?
    /// A limit is declared somewhere inside this prop's type (fields of objects, array items).
    let hasNestedLimits: Bool

    init(_ name: String, _ type: OpenUIPropType, required: Bool = false, default defaultValue: OpenUIValue? = nil,
                bindable: Bool = false, limit: OpenUIPropLimit? = nil, minItems: Int? = nil, description: String? = nil) {
        self.name = name; self.type = type; self.isRequired = required; self.defaultValue = defaultValue
        self.isBindable = bindable; self.limit = limit; self.minItems = minItems
        self.description = description.flatMap { $0.isEmpty ? nil : $0 }
        hasNestedLimits = type.declaresLimits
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

    /// `any` (`OpenUIValue`), named or not.
    var isAny: Bool {
        switch self {
        case .any: return true
        case .named(_, let inner): return inner.isAny
        default: return false
        }
    }

    /// A field somewhere inside declares a limit.
    var declaresLimits: Bool {
        switch self {
        case .string, .number, .bool, .action, .any, .choice, .component, .literal: return false
        case .array(let item), .record(let item): return item.declaresLimits
        case .union(let types): return types.contains { $0.declaresLimits }
        case .object(let fields): return fields.contains { $0.limit != nil || $0.hasNestedLimits }
        case .named(_, let inner): return inner.declaresLimits
        }
    }
}

/// A cap on a prop's value, applied before the view sees it (react-ui has none; native only).
public enum OpenUIPropLimit: Sendable, Equatable {
    /// At most `OpenUILimits.tableRows` items.
    case tableRows
    /// At most `OpenUILimits.chartPoints` items.
    case chartPoints
    /// A number clamped to `0...OpenUILimits.chartHeight`.
    case chartHeight
    /// A string cut to `OpenUILimits.markdownCharacters`.
    case markdown
    /// A custom component's own caps.
    case items(Int)
    case range(ClosedRange<Double>)
    case characters(Int)
}

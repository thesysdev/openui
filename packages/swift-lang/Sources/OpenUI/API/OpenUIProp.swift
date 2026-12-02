// react-lang defineComponent's `props` (a zod object): one declaration per positional argument, in
// order. The library spec (JSON Schema `$defs` and the prompt signature) is generated from these
// (Lang/LibrarySpec.swift), so the order here is the order the model writes arguments in.

/// One prop of a component, in positional order. What the macros expand to; not for apps.
@_documentation(visibility: internal)
public struct OpenUIProp: Sendable {
    public let name: String
    public let type: OpenUIPropType
    /// The model must pass it. A prop with a `default` is optional for the model and required in
    /// the schema (zod `.default()`).
    public let isRequired: Bool
    public let defaultValue: OpenUIValue?
    /// Accepts a `$variable` as a two-way binding (react-lang `reactive()`): read and write it with
    /// the context's `binding(_:)`.
    public let isBindable: Bool
    /// A cap the renderer applies before the view sees the value (a `size-limit` error reports it).
    /// A field of an object prop (or of an array's objects) may declare one too: it is applied to
    /// that field wherever it occurs.
    public let limit: OpenUIPropLimit?
    /// zod `.min(n)` on an array: `"minItems": n` in the schema. The schema states it for the
    /// model; the runtime keeps shorter arrays (lang-core does not check it either).
    public let minItems: Int?
    /// What the model is told about this prop (zod `.describe()`): JSON Schema `description` in
    /// the library spec. Keep it short: it is sent with every prompt.
    public let description: String?
    /// A limit is declared somewhere inside this prop's type (fields of objects, array items).
    let hasNestedLimits: Bool

    public init(_ name: String, _ type: OpenUIPropType, required: Bool = false, default defaultValue: OpenUIValue? = nil,
                bindable: Bool = false, limit: OpenUIPropLimit? = nil, minItems: Int? = nil, description: String? = nil) {
        self.name = name; self.type = type; self.isRequired = required; self.defaultValue = defaultValue
        self.isBindable = bindable; self.limit = limit; self.minItems = minItems
        self.description = description.flatMap { $0.isEmpty ? nil : $0 }
        hasNestedLimits = type.declaresLimits
    }

    /// Optional for the model (`name?:` in the signature): not required, or with a default (zod
    /// `.optional()` and `.default()`).
    var isOptionalInSignature: Bool { !isRequired || defaultValue != nil }

    /// `z.string()`.
    public static func string(_ name: String, required: Bool = false, default value: String? = nil,
                              bindable: Bool = false, limit: OpenUIPropLimit? = nil, description: String? = nil) -> OpenUIProp {
        OpenUIProp(name, .string, required: required, default: value.map { .string($0) }, bindable: bindable, limit: limit,
                   description: description)
    }
    /// `z.number()`.
    public static func number(_ name: String, required: Bool = false, default value: Double? = nil,
                              bindable: Bool = false, limit: OpenUIPropLimit? = nil, description: String? = nil) -> OpenUIProp {
        OpenUIProp(name, .number, required: required, default: value.map { .number($0) }, bindable: bindable, limit: limit,
                   description: description)
    }
    /// `z.boolean()`.
    public static func bool(_ name: String, required: Bool = false, default value: Bool? = nil,
                            bindable: Bool = false, description: String? = nil) -> OpenUIProp {
        OpenUIProp(name, .bool, required: required, default: value.map { .bool($0) }, bindable: bindable, description: description)
    }
    /// `z.enum([...])`.
    public static func choice(_ name: String, _ values: [String], required: Bool = false, default value: String? = nil,
                              bindable: Bool = false, description: String? = nil) -> OpenUIProp {
        OpenUIProp(name, .choice(values), required: required, default: value.map { .string($0) }, bindable: bindable,
                   description: description)
    }
    /// An action expression (`Action([...])`, `@ToAssistant(...)`, ...).
    public static func action(_ name: String, required: Bool = false, description: String? = nil) -> OpenUIProp {
        OpenUIProp(name, .action, required: required, description: description)
    }
    /// One component of one of these types (`Button.ref`, or a union of refs).
    public static func component(_ name: String, of types: [String], required: Bool = false, description: String? = nil) -> OpenUIProp {
        OpenUIProp(name, .component(types), required: required, description: description)
    }
    /// A list of components of these types, or of anything when `types` is nil (`any[]`).
    /// `minItems`: zod `.min(n)` (schema only).
    public static func children(_ name: String, of types: [String]? = nil, required: Bool = false,
                                default value: OpenUIValue? = nil, limit: OpenUIPropLimit? = nil,
                                minItems: Int? = nil, description: String? = nil) -> OpenUIProp {
        OpenUIProp(name, .array(types.map { .component($0) } ?? .any), required: required, default: value, limit: limit,
                   minItems: minItems, description: description)
    }
    /// `z.array(...)` of scalars or objects. `minItems`: zod `.min(n)` (schema only).
    public static func array(_ name: String, of type: OpenUIPropType, required: Bool = false,
                             limit: OpenUIPropLimit? = nil, minItems: Int? = nil, description: String? = nil) -> OpenUIProp {
        OpenUIProp(name, .array(type), required: required, limit: limit, minItems: minItems, description: description)
    }
    /// `z.record(z.string(), value)`: an object with any keys and values of one type.
    public static func record(_ name: String, of value: OpenUIPropType, required: Bool = false,
                              bindable: Bool = false, description: String? = nil) -> OpenUIProp {
        OpenUIProp(name, .record(value), required: required, bindable: bindable, description: description)
    }
    /// `z.object({...})`.
    public static func object(_ name: String, _ fields: [OpenUIProp], required: Bool = false, description: String? = nil) -> OpenUIProp {
        OpenUIProp(name, .object(fields), required: required, description: description)
    }
    /// `z.union([...])`.
    public static func union(_ name: String, _ types: [OpenUIPropType], required: Bool = false, description: String? = nil) -> OpenUIProp {
        OpenUIProp(name, .union(types), required: required, description: description)
    }
    /// `z.any()`.
    public static func any(_ name: String, required: Bool = false, limit: OpenUIPropLimit? = nil, description: String? = nil) -> OpenUIProp {
        OpenUIProp(name, .any, required: required, limit: limit, description: description)
    }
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

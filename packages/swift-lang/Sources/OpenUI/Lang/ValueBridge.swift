// Native only: construction and reads of OpenUIValue for apps, and the Foundation / Codable bridge.
// Values built here are host data: the language never reads them as elements, actions or bindings
// (deviation 2 in OpenUILang's Provenance.swift).
import Foundation
import OpenUILang

extension PropValue {
    // MARK: Construction (host data)

    /// An array of values (host data).
    public static func array(_ items: [OpenUIValue]) -> OpenUIValue { .list(items) }

    /// An object; a dictionary literal keeps its key order: `.object(["summary": .string("Sunny")])`.
    public static func object(_ pairs: KeyValuePairs<String, OpenUIValue>) -> OpenUIValue {
        .record(pairs.map { ($0.key, $0.value) })
    }

    /// Converts a `JSONSerialization` value (`NSNull`, `NSNumber`, `String`, arrays, `[String: Any]`).
    /// Object keys are sorted (Foundation dictionaries have no order). Anything else, and nesting
    /// deeper than the parser's budget, reads as null.
    public init(jsonObject: Any) {
        self = PropValue.fromFoundation(jsonObject, depth: 0)
    }

    /// Decodes JSON text (`JSON.parse`), keeping key order. Throws a parser error for bad JSON.
    public init(json: String) throws {
        self = try PropValue(json: LangText(json))
    }

    /// Encodes any `Encodable` value through JSON.
    public init<T: Encodable>(encoding value: T) throws {
        let data = try JSONEncoder().encode(value)
        try self.init(json: String(decoding: data, as: UTF8.self))
    }

    // MARK: Reads

    /// The string, when this is a string.
    public var stringValue: String? { if case .string(let s) = kind { return s.string }; return nil }
    /// The number, when this is a number.
    public var numberValue: Double? { if case .number(let n) = kind { return n }; return nil }
    /// The boolean, when this is a boolean.
    public var boolValue: Bool? { if case .bool(let b) = kind { return b }; return nil }
    /// The items, when this is an array.
    public var arrayValue: [OpenUIValue]? { if case .array(let a) = kind { return a.items }; return nil }
    /// True for null (and JavaScript `undefined`).
    public var isNull: Bool { if case .null = kind { return true }; return false }
    /// An object's own value for `key` (nil for a missing key or a non-object).
    public subscript(key key: String) -> OpenUIValue? {
        if case .object(let o) = kind { return o[key] }
        return nil
    }
    /// An array's item at `index` (nil when out of range or not an array).
    public subscript(index index: Int) -> OpenUIValue? {
        if case .array(let a) = kind, a.items.indices.contains(index) { return a.items[index] }
        return nil
    }
    /// JavaScript `String(value)`: `15.7` -> "15.7", `true` -> "true", arrays joined with ",".
    public var displayString: String { toJSString().string }

    /// The value as `JSONSerialization` objects (`NSNull`, `Bool`, `Int`/`Double`, `String`, arrays,
    /// `[String: Any]`). Elements, actions and bindings become their lang-core object form.
    public var jsonObject: Any {
        // `json()` always writes valid JSON, so this cannot fail; NSNull keeps the accessor total.
        (try? JSONSerialization.jsonObject(with: Data(json().string.utf8), options: [.fragmentsAllowed])) ?? NSNull()
    }

    /// JSON text (`JSON.stringify`).
    public var jsonString: String { json().string }

    /// Decodes the value into a `Decodable` type through JSON.
    public func decode<T: Decodable>(_ type: T.Type = T.self) throws -> T {
        try JSONDecoder().decode(type, from: Data(json().string.utf8))
    }

    private static func fromFoundation(_ value: Any, depth: Int) -> PropValue {
        guard depth < nestingLimit else { return .null }
        switch value {
        case let n as NSNumber:
            return CFGetTypeID(n) == CFBooleanGetTypeID() ? .bool(n.boolValue) : .number(n.doubleValue)
        case let s as String:
            return .string(s)
        case let items as [Any]:
            return .list(items.map { fromFoundation($0, depth: depth + 1) })
        case let object as [String: Any]:
            return .record(object.keys.sorted().map { ($0, fromFoundation(object[$0]!, depth: depth + 1)) })
        case let value as PropValue:
            return value
        default:
            return .null
        }
    }
}

/// A message's state (react-lang `Record<string, unknown>`): `$`-prefixed keys are bound variables,
/// the other keys are form and page fields (`{field: {value: ...}}`). What `onStateUpdate` delivers
/// and `initialState` restores.
public struct OpenUIState: Sendable, Equatable, CustomStringConvertible {
    let object: PropObject

    init(_ object: PropObject) { self.object = object }

    /// From state pairs: `OpenUIState(["$count": .number(2)])`.
    public init(_ pairs: KeyValuePairs<String, OpenUIValue>) {
        object = PropObject(pairs.map { ($0.key, $0.value) })
    }

    /// From JSON text saved earlier with `json`.
    public init(json: String) throws {
        let value = try PropValue(json: LangText(json))
        guard case .object(let o) = value.kind else {
            throw OpenUIError(source: .runtime, code: .parseFailed, message: "The state JSON must be an object")
        }
        object = o
    }

    /// From a `JSONSerialization` dictionary.
    public init(jsonObject: [String: Any]) {
        if case .object(let o) = PropValue(jsonObject: jsonObject).kind { object = o } else { object = .empty }
    }

    /// The keys, in the order they were first set.
    public var keys: [String] { object.keys }
    /// A key's value (nil when absent).
    public subscript(key: String) -> OpenUIValue? { object[key] }
    /// The state as JSON text, for persistence.
    public var json: String { PropValue(.object(object)).json().string }
    /// The state as `JSONSerialization` objects.
    public var jsonObject: [String: Any] { (PropValue(.object(object)).jsonObject as? [String: Any]) ?? [:] }
    public var description: String { json }
    /// The state as one object value.
    public var value: OpenUIValue { PropValue(.object(object)) }
}

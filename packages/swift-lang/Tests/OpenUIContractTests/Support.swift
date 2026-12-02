// What the generated test components use: the recorder (props, handles, events), the observed tree
// (a preference every component, slot and text reports, read back in document order as react's DOM
// snapshot), and value encoding in react's capture format (capture.mjs `ser`).
#if os(macOS)
import Foundation
@testable import OpenUI
@testable import OpenUILang
import SwiftUI

// MARK: JSON values

/// An object with its key order (JavaScript insertion order), for `JSON.stringify`-equal text.
struct COrdered: @unchecked Sendable {
    var pairs: [(String, Any)]
    var dict: [String: Any] { Dictionary(pairs.map { ($0.0, $0.1) }, uniquingKeysWith: { a, _ in a }) }
}

/// Absent (react: no key) — natively an optional left nil reads as null.
struct CAbsent {}

func cobject(_ pairs: [(String, Any)]) -> Any { COrdered(pairs: pairs) }
func ccomponent(_ type: String, _ props: [(String, Any)]) -> Any {
    COrdered(pairs: [("$component", type), ("props", COrdered(pairs: props))])
}

/// JavaScript number text (`String(x)`).
func jsNumber(_ x: Double) -> String { OpenUIValue(.number(x)).displayString }

/// JSON.stringify of an encoded value (key order kept).
func jsStringify(_ v: Any) -> String {
    switch v {
    case let o as COrdered:
        return "{" + o.pairs.filter { !($0.1 is CAbsent) }.map { jsString($0.0) + ":" + jsStringify($0.1) }.joined(separator: ",") + "}"
    case let d as [String: Any]:
        return "{" + d.keys.sorted().map { jsString($0) + ":" + jsStringify(d[$0]!) }.joined(separator: ",") + "}"
    case let a as [Any]: return "[" + a.map(jsStringify).joined(separator: ",") + "]"
    case let s as String: return jsString(s)
    case let b as Bool: return b ? "true" : "false"
    case let n as Double: return n.isFinite ? jsNumber(n) : "null"
    case let n as Int: return String(n)
    case let n as NSNumber:
        if CFGetTypeID(n) == CFBooleanGetTypeID() { return n.boolValue ? "true" : "false" }
        return jsNumber(n.doubleValue)
    case is NSNull, is CAbsent: return "null"
    default: return "\"<\(type(of: v))>\""
    }
}

func jsString(_ s: String) -> String {
    let data = try! JSONSerialization.data(withJSONObject: [s], options: [.withoutEscapingSlashes, .fragmentsAllowed])
    let text = String(decoding: data, as: UTF8.self)
    return String(text.dropFirst().dropLast())
}

/// Foundation JSON (dictionaries, arrays, NSNumber, NSNull) of an encoded value, for comparison.
func cplain(_ v: Any) -> Any {
    switch v {
    case let o as COrdered:
        var d: [String: Any] = [:]
        for (k, x) in o.pairs where !(x is CAbsent) { d[k] = cplain(x) }
        return d
    case let d as [String: Any]: return d.mapValues(cplain)
    case let a as [Any]: return a.map(cplain)
    case is CAbsent: return NSNull()
    default: return v
    }
}

// MARK: Encoding (react's `ser`)

@MainActor protocol CEncodable { var cjson: Any { get } }
@MainActor protocol CDrawable { var cdraw: AnyView { get } }

@MainActor func cenc(_ v: Any) -> Any {
    switch v {
    case let e as CEncodable: return e.cjson
    case let s as String: return s
    case let d as Double: return d.isFinite ? d : COrdered(pairs: [("$number", d.isNaN ? "NaN" : (d > 0 ? "Infinity" : "-Infinity"))])
    case let i as Int: return i
    case let b as Bool: return b
    default: return "<\(type(of: v))>"
    }
}

extension Optional: CEncodable {
    @MainActor var cjson: Any {
        switch self {
        case .some(let w): return cenc(w)
        case .none: return NSNull()
        }
    }
}
extension Array: CEncodable { @MainActor var cjson: Any { map { cenc($0) } } }
extension Dictionary: CEncodable where Key == String {
    @MainActor var cjson: Any { COrdered(pairs: keys.sorted().map { ($0, cenc(self[$0]!)) }) }
}

extension PropValue: CEncodable {
    @MainActor var cjson: Any { cvalue(self) }
}

/// An evaluated value in capture format.
func cvalue(_ v: OpenUIValue) -> Any {
    if v.isUndefined { return COrdered(pairs: [("$undefined", true)]) }
    switch v.kind {
    case .null: return NSNull()
    case .bool(let b): return b
    case .number(let n): return n.isFinite ? n : COrdered(pairs: [("$number", n.isNaN ? "NaN" : (n > 0 ? "Infinity" : "-Infinity"))])
    case .string(let s): return s.string
    case .array(let a): return a.items.map(cvalue)
    case .object(let o): return COrdered(pairs: o.entries.map { ($0.key, cvalue($0.value)) })
    case .element(let e):
        var pairs: [(String, Any)] = [("$component", e.typeName)]
        if let sid = e.statementId { pairs.append(("statementId", sid)) }
        pairs.append(("props", COrdered(pairs: e.props.entries.map { ($0.key, cvalue($0.value)) })))
        return COrdered(pairs: pairs)
    case .action(let plan): return cplan(plan)
    case .binding(let b): return COrdered(pairs: [("$binding", b.target)])
    }
}

func cplan(_ plan: OpenUIActionPlanValue) -> Any {
    COrdered(pairs: [("$action", plan.steps.map { step -> Any in
        switch step {
        case .run(let id, let ref): return COrdered(pairs: [("type", "run"), ("statementId", id), ("refType", ref.rawValue)])
        case .continueConversation(let m, let ctx):
            return COrdered(pairs: [("type", "continue_conversation"), ("message", m.string), ("context", ctx.map(cvalue) ?? COrdered(pairs: [("$undefined", true)]))])
        case .openURL(let u): return COrdered(pairs: [("type", "open_url"), ("url", u.string)])
        case .set(let t, _): return COrdered(pairs: [("type", "set"), ("target", t), ("valueAST", "<ast>")])
        case .reset(let ts): return COrdered(pairs: [("type", "reset"), ("targets", ts)])
        case .custom(let name, let params):
            return COrdered(pairs: [("type", "custom_action"), ("name", name), ("params", cvalue(OpenUIValue(.object(params))))])
        case .unknown(let v): return COrdered(pairs: [("type", "<unknown>"), ("value", cvalue(v))])
        }
    })])
}

extension OpenUIActionPlan: CEncodable { @MainActor var cjson: Any { cplan(action) } }
extension OpenUIRules: CEncodable { @MainActor var cjson: Any { cvalue(openUIValue) } }
extension OpenUIChild {
    /// The child's data props (`$bindings` resolved), react `child.props` minus its slots.
    @MainActor var cprops: COrdered { COrdered(pairs: OpenUINodeInfo(node).props.map { ($0.name, cvalue($0.value)) }) }
}
extension OpenUIEntry: CEncodable {
    @MainActor var cjson: Any {
        switch self {
        case .scalar(let v): return cvalue(v)
        case .child(let c):
            var pairs: [(String, Any)] = [("$component", c.typeName)]
            if let sid = c.node.element.statementId { pairs.append(("statementId", sid)) }
            pairs.append(("props", c.cprops))
            return COrdered(pairs: pairs)
        }
    }
}
/// The items the component received (react `props.children`), raw: nulls, objects and nested arrays kept.
extension OpenUIChildren: CEncodable { @MainActor var cjson: Any { values.map(cvalue) } }

/// react's `JSON.stringify(ser(value))` for a meta slot.
@MainActor func cjsonText(_ v: Any) -> String { jsStringify(cenc(v)) }

// MARK: Drawing (react-lang renderNode)

@MainActor func cdrawAny(_ v: Any) -> AnyView {
    switch v {
    case let d as CDrawable: return d.cdraw
    case let s as String: return AnyView(CText(s))
    case let d as Double: return AnyView(CText(jsNumber(d)))
    case let i as Int: return AnyView(CText(String(i)))
    case let b as Bool: return AnyView(CText(b ? "true" : "false"))
    default: return AnyView(EmptyView())
    }
}

extension Optional: CDrawable {
    @MainActor var cdraw: AnyView {
        switch self {
        case .some(let w): return cdrawAny(w)
        case .none: return AnyView(EmptyView())
        }
    }
}
extension Array: CDrawable {
    @MainActor var cdraw: AnyView {
        let items = self.map { $0 as Any }
        return AnyView(ForEach(items.indices, id: \.self) { cdrawAny(items[$0]) })
    }
}
extension Dictionary: CDrawable where Key == String { @MainActor var cdraw: AnyView { AnyView(EmptyView()) } }
extension OpenUIActionPlan: CDrawable { @MainActor var cdraw: AnyView { AnyView(EmptyView()) } }
extension OpenUIRules: CDrawable { @MainActor var cdraw: AnyView { AnyView(EmptyView()) } }
extension OpenUIEntry: CDrawable {
    @MainActor var cdraw: AnyView {
        switch self {
        case .scalar(let v): return AnyView(CText(v.displayString))
        case .child(let c): return AnyView(c)
        }
    }
}
extension OpenUIChildren: CDrawable {
    @MainActor var cdraw: AnyView {
        let keyed = OpenUIEntry.keyed(Array(self))
        return AnyView(ForEach(keyed, id: \.key) { $0.entry.cdraw })
    }
}
extension PropValue: CDrawable {
    /// renderNode of a value: scalars as text, arrays item by item, a component as itself
    /// (`OpenUIRender` finds it among the children), null and objects as nothing.
    @MainActor var cdraw: AnyView {
        switch kind {
        case .string, .number, .bool: return AnyView(CText(displayString))
        case .array(let a):
            let items = a.items
            return AnyView(ForEach(items.indices, id: \.self) { items[$0].cdraw })
        case .element: return AnyView(OpenUIRender(self))
        case .null, .object, .action, .binding: return AnyView(EmptyView())
        }
    }
}

// MARK: The observed tree

indirect enum CItem: Equatable, Sendable {
    case text(String)
    case comp(token: Int, type: String, sid: String?, items: [CItem])
    case slot(String, meta: Bool, items: [CItem])
}

struct CTreeKey: PreferenceKey {
    static let defaultValue: [CItem] = []
    static func reduce(value: inout [CItem], nextValue: () -> [CItem]) { value += nextValue() }
}

struct CText: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(verbatim: text).preference(key: CTreeKey.self, value: [.text(text)]) }
}

struct CSlot<Content: View>: View {
    let key: String
    let content: Content
    init(_ key: String, @ViewBuilder content: () -> Content) { self.key = key; self.content = content() }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) { content }
            .transformPreference(CTreeKey.self) { $0 = [.slot(key, meta: false, items: $0)] }
    }
}

struct CMeta: View {
    let key: String
    let value: String
    init(_ key: String, _ value: String) { self.key = key; self.value = value }
    var body: some View {
        Color.clear.frame(width: 0, height: 0)
            .preference(key: CTreeKey.self, value: [.slot(key, meta: true, items: [.text(value)])])
    }
}

struct CShell<Content: View>: View {
    let token: Int
    let type: String
    let sid: String?
    let content: Content
    init(_ token: Int, _ type: String, _ sid: String?, @ViewBuilder content: () -> Content) {
        self.token = token; self.type = type; self.sid = sid; self.content = content()
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) { content }
            .transformPreference(CTreeKey.self) { [token, type, sid] in $0 = [.comp(token: token, type: type, sid: sid, items: $0)] }
    }
}

// MARK: Recorder

/// What a step can do to a component (react capture's `handles`): each returns a result note or nil.
struct CHandles {
    var press: (@MainActor () -> String?)? = nil
    var forcePress: (@MainActor () -> String?)? = nil
    var type: (@MainActor (String) -> String?)? = nil
    var focus: (@MainActor () -> String?)? = nil
    var blur: (@MainActor () -> String?)? = nil
    var set: (@MainActor (Any) -> String?)? = nil
}

@MainActor enum CRec {
    struct Render { let props: [(String, Any)]; let handles: CHandles }
    static var renders: [Int: Render] = [:]
    static var next = 0
    static var tree: [CItem] = []
    static var events: [[String: Any]] = []
    static var stepLabel = "mount"
    static var isStreaming = false
    static var probeLast: [String: String] = [:]

    static func reset() {
        renders = [:]; tree = []; events = []; stepLabel = "mount"; isStreaming = false; probeLast = [:]
        CFunctions.reset()
    }

    static func register(props: [(String, Any)], handles: CHandles) -> Int {
        next += 1
        renders[next] = Render(props: props, handles: handles)
        return next
    }

    static func record(_ kind: String, _ payload: [String: Any]) {
        var e = payload
        e["kind"] = kind
        e["step"] = stepLabel
        e["streaming"] = isStreaming
        if ProcessInfo.processInfo.environment["OPENUI_CONTRACT_TRACE"] != nil { print("  EV \(Date().timeIntervalSince1970) \(kind) \(payload)") }
        events.append(e)
    }

    static func probe(_ token: Int, _ key: String, loading: Bool, streaming: Bool) -> Int {
        let state = "\(loading)/\(streaming)"
        if probeLast[key] != state {
            probeLast[key] = state
            record("probe", ["loading": loading, "isStreaming": streaming])
        }
        return token
    }
}

/// Library function calls (functions run off the main actor).
enum CFunctions {
    nonisolated(unsafe) private static var calls: [(String, Any)] = []
    private static let lock = NSLock()
    static func record(_ name: String, _ args: [(String, Any)]) {
        lock.lock(); calls.append((name, COrdered(pairs: args))); lock.unlock()
    }
    static func take() -> [(String, Any)] {
        lock.lock(); defer { calls = []; lock.unlock() }
        return calls
    }
    static func reset() { _ = take() }
}

// MARK: Writes

/// A binding role's `set`: the step's value decoded as the binding's type.
@MainActor func cset<T: OpenUIBindable>(_ b: OpenUIBinding<T>, _ v: Any, as: T.Type) -> String? {
    let value = jsonValue(v)
    guard let x = T(openUIValue: value) else { return "native: \(value.jsonString) does not decode as \(T.self); not written" }
    b.binding.wrappedValue = x
    return nil
}

/// A field's `type`: the text as the field's value type.
@MainActor func cassign<T: OpenUIBindable>(_ b: Binding<T>, _ text: String, as: T.Type) -> String? {
    // A Bool field cannot hold text: typing into it is a check (react stores the text as typed;
    // the scenario's capture is read with that text as `true`, see `reactRewrites`).
    if T.self == Bool?.self || T.self == Bool.self, let x = T(openUIValue: .bool(true)) {
        b.wrappedValue = x
        return nil
    }
    guard let x = T(openUIValue: .string(text)) else { return "native: \"\(text)\" does not decode as \(T.self); not written" }
    b.wrappedValue = x
    return nil
}

func jsonValue(_ v: Any) -> OpenUIValue {
    let data = try! JSONSerialization.data(withJSONObject: v, options: [.fragmentsAllowed])
    return try! OpenUIValue(json: String(decoding: data, as: UTF8.self))
}

// MARK: Inspect role

/// One line per child: `Type{props json}`, `string:"s"`, `null:null`, `array(n)`.
@MainActor func cinspect(_ v: Any) -> String {
    var lines: [String] = []
    func line(_ x: Any) {
        switch x {
        case let e as OpenUIEntry:
            switch e {
            case .child(let c): lines.append(c.typeName + jsStringify(c.cprops))
            case .scalar(let s): scalar(cvalue(s))
            }
        case let v as OpenUIValue:
            // A raw item (OpenUIChildren.values): a component as its element and evaluated props.
            if case .element(let e) = v.kind {
                lines.append(e.typeName + jsStringify(COrdered(pairs: e.props.entries.compactMap { p in
                    p.value.isAbsent || p.value == OpenUIValue.null ? nil : (p.key, cvalue(p.value)) })))
            } else { scalar(cvalue(v)) }
        case let enc as CEncodable:
            if let o = enc.cjson as? COrdered, let type = o.pairs.first(where: { $0.0 == "$component" })?.1 as? String,
               let props = o.pairs.first(where: { $0.0 == "props" })?.1 as? COrdered {
                // A typed child's nil optional is an absent prop (natively they read the same).
                lines.append(type + jsStringify(COrdered(pairs: props.pairs.filter { !($0.1 is NSNull) })))
            } else { scalar(enc.cjson) }
        default: scalar(cenc(x))
        }
    }
    func scalar(_ j: Any) {
        switch j {
        case is NSNull: lines.append("null:null")
        case let a as [Any]: lines.append("array(\(a.count))")
        case is String: lines.append("string:" + jsStringify(j))
        case is Bool: lines.append("boolean:" + jsStringify(j))
        case is Double, is Int: lines.append("number:" + jsStringify(j))
        default: lines.append("object:" + jsStringify(j))
        }
    }
    // react's component receives the raw items (only drawing flattens): OpenUIChildren.values.
    if let children = v as? OpenUIChildren { children.values.forEach { line($0) } }
    else if let items = v as? [Any] { items.forEach(line) }
    return lines.joined(separator: " | ")
}
#endif

// Compares a native run with react-lang's capture (react/<id>.json), observation by observation
// (PORTING.md section 4). Every difference is one line `<observation>: react <x> | swift <y>`.
#if os(macOS)
import Foundation
@testable import OpenUI
@testable import OpenUILang

/// Components that are models natively (data their parent reads; they draw nothing).
let modelTypes: Set<String> = ["Series", "Point", "Line"]

struct Comparison {
    var diffs: [String] = []
    mutating func add(_ what: String, _ react: Any, _ swift: Any) {
        diffs.append("\(what): react \(short(react)) | swift \(short(swift))")
    }
    /// A difference an owner verdict keeps on purpose (CATALOG's quirks; FIX-ROUND-1.md).
    mutating func intended(_ verdict: String, _ what: String, _ react: Any, _ swift: Any) {
        diffs.append(intendedPrefix(verdict) + "\(what): react \(short(react)) | swift \(short(swift))")
    }
}

/// The marker of a difference kept on purpose.
func intendedPrefix(_ verdict: String) -> String { "differs from react on purpose: \(verdict): " }

func short(_ v: Any, _ n: Int = 220) -> String {
    let s = jsonText(v)
    return s.count > n ? String(s.prefix(n)) + "…" : s
}

// MARK: Value normalization (absent = undefined = null natively; children as renderNode sees them)

func isUndefinedMarker(_ v: Any) -> Bool { (v as? [String: Any])?["$undefined"] != nil }
func isNothing(_ v: Any?) -> Bool { v == nil || v is NSNull || isUndefinedMarker(v!) }

/// One value: `$undefined`/null keys dropped, a plan as its step list, a component reference as its
/// type (a model with its props), numbers as doubles.
func norm(_ v: Any) -> Any { norm(v, inComponent: false) }

func norm(_ v: Any, inComponent: Bool) -> Any {
    if let d = v as? [String: Any] {
        if d["$undefined"] != nil { return NSNull() }
        if let steps = d["$action"] as? [Any] { return ["$action": steps.map { normStep($0) }] }
        if let type = d["$component"] as? String {
            // react's capture expands one component level; a model's props are compared through it.
            if modelTypes.contains(type), !inComponent {
                return ["$component": type, "props": norm(d["props"] ?? [String: Any](), inComponent: true)]
            }
            return ["$component": type]
        }
        var out: [String: Any] = [:]
        for (k, x) in d where !isNothing(x) && k != "componentType" { out[k] = norm(x, inComponent: inComponent) }
        return out
    }
    if let a = v as? [Any] { return a.map { norm($0, inComponent: inComponent) } }
    if let n = v as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID() { return n.doubleValue }
    return v
}

func normStep(_ s: Any) -> Any {
    guard var d = s as? [String: Any] else { return s }
    d["valueAST"] = nil
    return norm(d)
}

/// react-lang renderNode of a children prop: nested arrays in place, null and plain objects left out.
func renderProjection(_ v: Any) -> [Any] {
    if let a = v as? [Any] { return a.flatMap(renderProjection) }
    if let d = v as? [String: Any] { return d["$component"] != nil ? [norm(d)] : [] }
    if v is NSNull { return [] }
    return [norm(v)]
}

func same(_ a: Any, _ b: Any) -> Bool { jsonText(a) == jsonText(b) }

/// The library's props by component name: name -> (prop -> type).
func propTypes(_ scn: [String: Any]) -> [String: [String: Any]] {
    var out: [String: [String: Any]] = [:]
    for case let c as [String: Any] in (scn["library"] as? [String: Any])?["components"] as? [Any] ?? [] {
        var props: [String: Any] = [:]
        for case let p as [String: Any] in c["props"] as? [Any] ?? [] { props[p["name"] as! String] = p["type"] }
        out[c["name"] as! String] = props
    }
    return out
}

// MARK: Trees

/// react's renderer wrappers (the busy/spinner box while a query loads) unwrapped: natively the
/// message is dimmed under a spinner outside the components (compared through the probe).
func unwrapped(_ items: [Any]) -> [Any] {
    items.flatMap { item -> [Any] in
        guard var node = item as? [String: Any] else { return [item] }
        if node["wrapper"] != nil { return unwrapped(node["items"] as? [Any] ?? []) }
        if var rendered = node["rendered"] as? [String: Any] {
            for (k, v) in rendered { if let a = v as? [Any] { rendered[k] = unwrapped(a) } }
            node["rendered"] = rendered
        }
        return [node]
    }
}

/// A react tree with model components taken out (natively they draw nothing).
func withoutModels(_ items: [Any]) -> [Any] {
    items.compactMap { item -> Any? in
        guard var node = item as? [String: Any] else { return item }
        if modelTypes.contains(node["type"] as? String ?? "") { return nil }
        var rendered = node["rendered"] as? [String: Any] ?? [:]
        for (k, v) in rendered {
            if let a = v as? [Any] {
                let kept = withoutModels(a)
                rendered[k] = kept.isEmpty ? nil : (kept.count == 1 && kept[0] is String ? kept[0] : kept)
            }
        }
        node["rendered"] = rendered
        return node
    }
}

/// The text model components drew in a react tree.
func modelText(_ items: [Any]) -> [String] {
    var out: [String] = []
    for case let node as [String: Any] in items {
        let rendered = node["rendered"] as? [String: Any] ?? [:]
        if modelTypes.contains(node["type"] as? String ?? "") {
            out.append(textOf([node]))
            continue
        }
        for v in rendered.values { if let a = v as? [Any] { out += modelText(a) } }
    }
    return out
}

/// The tree's shape: types, statement ids, content text and meta slots (but `value`, compared on
/// its own; `reactive`, which has no native counterpart; and `form`: natively the form scope is a
/// class whose renamed name a child that does not redraw reads stale, so the form a press belongs
/// to is compared through onAction's formName and formState).
func skeleton(_ items: [Any]) -> String {
    items.map { item -> String in
        if let s = item as? String { return jsString(collapse(s)) }
        guard let node = item as? [String: Any] else { return "?" }
        let type = node["type"] as? String ?? "?"
        let sid = (node["statementId"] as? String).map { "@" + $0 } ?? ""
        let rendered = node["rendered"] as? [String: Any] ?? [:]
        let slots = rendered.keys.sorted().compactMap { k -> String? in
            if k == "value" || k == "reactive" || k == "form" { return nil }
            let v = rendered[k]!
            if let s = v as? String { return "\(k)=\(jsString(collapse(s)))" }
            return "\(k)=[\(skeleton(v as? [Any] ?? []))]"
        }
        return "\(type)\(sid){\(slots.joined(separator: ","))}"
    }.joined(separator: ",")
}

/// Components in document order.
func components(_ items: [Any]) -> [[String: Any]] {
    var out: [[String: Any]] = []
    for case let node as [String: Any] in items {
        out.append(node)
        let rendered = node["rendered"] as? [String: Any] ?? [:]
        for k in rendered.keys.sorted() { if let a = rendered[k] as? [Any] { out += components(a) } }
    }
    return out
}

/// A meta `value` slot (react: `JSON.stringify(ser(field.value))`): undefined and null read natively
/// as the type's empty value ("", 0, false, []), as the Swift README says.
func sameMetaValue(_ react: Any?, _ swift: Any?) -> Bool {
    func parse(_ v: Any?) -> Any {
        guard let s = v as? String, let d = s.data(using: .utf8),
              let j = try? JSONSerialization.jsonObject(with: d, options: [.fragmentsAllowed]) else { return NSNull() }
        return norm(j)
    }
    let r = parse(react), s = parse(swift)
    if same(r, s) { return true }
    if r is NSNull {
        if s is NSNull { return true }
        if let str = s as? String, str.isEmpty { return true }
        if let n = s as? Double, n == 0 { return true }
        if let n = s as? NSNumber, CFGetTypeID(n) == CFBooleanGetTypeID(), !n.boolValue { return true }
        if let a = s as? [Any], a.isEmpty { return true }
    }
    return false
}

/// Compares one step's tree, text and props.
func compareStep(_ i: Int, _ react: [String: Any], _ swift: NativeRun.Step, scn: [String: Any], hasModels: Bool,
                 into c: inout Comparison) {
    let label = react["step"] as? String ?? "\(i + 1)"
    var rTree = unwrapped(react["tree"] as? [Any] ?? [])
    var rText = collapse(react["text"] as? String ?? "")
    if hasModels {
        rTree = withoutModels(rTree)
        rText = textOf(rTree)
    }
    if rText != swift.text { c.add("text [\(label)]", rText, swift.text) }
    let rs = skeleton(rTree), ss = skeleton(swift.tree)
    if rs != ss {
        c.add("tree [\(label)]", rs, ss)
        return
    }
    // Same shape: compare each component's props and meta value.
    let types = propTypes(scn)
    for (rn, sn) in zip(components(rTree), components(swift.tree)) {
        let type = rn["type"] as? String ?? "?"
        let who = "\(type)\((rn["statementId"] as? String).map { "@" + $0 } ?? "")"
        let rRendered = rn["rendered"] as? [String: Any] ?? [:], sRendered = sn["rendered"] as? [String: Any] ?? [:]
        if rRendered["value"] != nil || sRendered["value"] != nil, !sameMetaValue(rRendered["value"], sRendered["value"]) {
            c.add("value [\(label)] \(who)", rRendered["value"] ?? "∅", sRendered["value"] ?? "∅")
        }
        let rProps = rn["props"] as? [String: Any] ?? [:]
        let sProps = cplain(sn["propsOrdered"] ?? COrdered(pairs: [])) as? [String: Any] ?? [:]
        let ptypes = types[type] ?? [:]
        for key in Set(rProps.keys).union(sProps.keys).sorted() {
            let rv = rProps[key], sv = sProps[key]
            // A two-way prop natively holds the current value (react: the written prop); the `value`
            // meta slot and the drawn text compare it.
            if let t = ptypes[key] as? [String: Any], t["binding"] != nil { continue }
            if let d = rv as? [String: Any], d["$binding"] != nil { continue }
            if isNothing(rv) && isNothing(sv) { continue }
            // A children prop is compared as received (react `props.children`, natively
            // OpenUIChildren.values): nulls, objects and nested arrays included.
            let a: Any = isNothing(rv) ? NSNull() : norm(rv!)
            let b: Any = isNothing(sv) ? NSNull() : norm(sv!)
            if !same(a, b) { c.add("props [\(label)] \(who).\(key)", a, b) }
        }
    }
}

// MARK: Events

func events(_ react: [String: Any]) -> [[String: Any]] {
    (react["steps"] as? [[String: Any]] ?? []).flatMap { step in
        (step["events"] as? [[String: Any]] ?? []).map { e in var e = e; e["step"] = step["step"]; return e }
    }
}

func collapsed(_ xs: [String]) -> [String] {
    var out: [String] = []
    for x in xs where out.last != x { out.append(x) }
    return out
}

func compareEvents(_ react: [String: Any], _ swift: NativeRun, keys: Set<String>, into c: inout Comparison) {
    let r = events(react), s = swift.events
    func of(_ es: [[String: Any]], _ kind: String) -> [[String: Any]] { es.filter { $0["kind"] as? String == kind } }

    // onError: the sequence of code lists, then the last list's errors field by field.
    let rErr = of(r, "onError"), sErr = of(s, "onError")
    let rCodes = collapsed(rErr.map { jsonText($0["codes"] ?? []) }), sCodes = collapsed(sErr.map { jsonText($0["codes"] ?? []) })
    if rCodes != sCodes { c.add("onError codes", "[" + rCodes.joined(separator: ",") + "]", "[" + sCodes.joined(separator: ",") + "]") }
    else if let rl = rErr.last?["errors"] as? [[String: Any]], let sl = sErr.last?["errors"] as? [[String: Any]] {
        for (i, (re, se)) in zip(rl, sl).enumerated() {
            for f in ["message", "statementId", "component", "path", "toolName", "severity", "hint", "source"] {
                let a = re[f].flatMap { isNothing($0) ? nil : $0 }, b = se[f]
                if a == nil && b == nil { continue }
                if a == nil || b == nil || !same(a!, b!) {
                    c.add("onError[\(i)].\(f) (\(re["code"] ?? ""))", a ?? "∅", b ?? "∅")
                }
            }
        }
    }

    if keys.contains("onAction") || !of(r, "onAction").isEmpty || !of(s, "onAction").isEmpty {
        let ra = of(r, "onAction").map { actionView($0["event"]) }, sa = of(s, "onAction").map { actionView($0["event"]) }
        if !same(ra, sa) { c.add("onAction", ra, sa) }
    }

    let ru = of(r, "onStateUpdate"), su = of(s, "onStateUpdate")
    if ru.isEmpty != su.isEmpty { c.add("onStateUpdate called", ru.count, su.count) }
    else if ru.count != su.count {
        // react fires twice per field edit (the same state twice in a row); natively once.
        let once = collapsed(ru.map { "\($0["step"] ?? "")|" + jsonText(norm($0["state"] ?? NSNull())) }).count
        if once == su.count { c.intended("f", "onStateUpdate count", ru.count, su.count) }
        else { c.add("onStateUpdate count", ru.count, su.count) }
    }
    if let a = ru.last?["state"], let b = su.last?["state"], !same(norm(a), norm(b)) { c.add("onStateUpdate last", norm(a), norm(b)) }

    let rc = of(r, "toolCall").map { ["tool": $0["tool"]!, "args": norm($0["args"] ?? NSNull())] as [String: Any] }
    let sc = of(s, "toolCall").map { ["tool": $0["tool"]!, "args": norm($0["args"] ?? NSNull())] as [String: Any] }
    if !same(rc, sc) { c.add("toolCalls", rc, sc) }
    func result(_ e: [String: Any]) -> Any {
        (e["ok"] as? Bool == true) ? ["tool": e["tool"]!, "ok": true, "value": norm(e["value"] ?? NSNull())]
            : ["tool": e["tool"]!, "ok": false, "error": e["error"] ?? ""] as [String: Any]
    }
    let rr = of(r, "toolResult").map(result), sr = of(s, "toolResult").map(result)
    if !same(rr, sr) { c.add("toolResults", rr, sr) }

    if keys.contains("functionCalls") {
        let rf = Set(of(r, "functionCall").map { jsonText(["name": $0["name"]!, "args": norm($0["args"] ?? [:])]) })
        let sf = Set(swift.functionCalls.map { jsonText(["name": $0.0, "args": norm(cplain($0.1))]) })
        if rf != sf { c.add("functionCalls", rf.sorted(), sf.sorted()) }
    }
    if keys.contains("probe") {
        let rp = collapsed(of(r, "probe").map { "\(jsonText($0["loading"]!))/\(jsonText($0["isStreaming"]!))" })
        let sp = collapsed(of(s, "probe").map { "\(jsonText($0["loading"]!))/\(jsonText($0["isStreaming"]!))" })
        if rp != sp { c.add("probe", rp, sp) }
    }
}

/// An action event without what has no native counterpart (`componentType`; formState of a link).
func actionView(_ e: Any?) -> Any {
    guard let e = e as? [String: Any] else { return NSNull() }
    var out: [String: Any] = ["type": e["type"] ?? NSNull(), "humanFriendlyMessage": e["humanFriendlyMessage"] ?? ""]
    out["params"] = norm(e["params"] ?? [String: Any]())
    // Swift sends links to `openURL` (README): only the URL is observable there.
    if e["type"] as? String != "open_url" {
        out["formName"] = isNothing(e["formName"]) ? NSNull() : e["formName"]!
        out["formState"] = isNothing(e["formState"]) ? NSNull() : norm(e["formState"]!)
    }
    return out
}

// MARK: Spec

func compareSpec(_ react: [String: Any], _ library: OpenUILibrary, keys: Set<String>, into c: inout Comparison) {
    let spec = try! OpenUIValue(json: library.specJSON)
    if keys.contains("signatures"), let rs = react["signatures"] as? [String: String] {
        for (name, sig) in rs.sorted(by: { $0.key < $1.key }) {
            let native = spec[key: "components"]?[key: name]?[key: "signature"]?.stringValue ?? "∅"
            if native != sig { c.add("signature \(name)", sig, native) }
        }
    }
    if keys.contains("jsonSchemaDefsOrder"), let order = react["jsonSchemaDefsOrder"] as? [String] {
        var native: [String] = []
        if case .object(let o)? = spec[key: "schema"]?[key: "$defs"]?.kind { native = o.keys }
        if native != order { c.add("$defs order", order, native) }
    }
}
#endif

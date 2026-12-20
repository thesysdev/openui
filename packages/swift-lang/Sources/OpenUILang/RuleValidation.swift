import Foundation

// lang-core utils/validation.ts: ParsedRule, parseStructuredRules, validate, builtInValidators, isEmpty.

/// lang-core `ParsedRule`: one form validation rule (`{type: "minLength", arg: 3}`).
public struct ParsedRule: Sendable {
    public let type: String
    public let arg: PropValue?
    public init(type: String, arg: PropValue? = nil) { self.type = type; self.arg = arg }
}

/// lang-core validation.ts: parseStructuredRules (`{required: true, minLength: 5}`; false and null skip a rule).
public func parseStructuredRules(_ rules: PropValue) -> [ParsedRule] {
    guard let o = rules.objectValue else { return [] }
    var out: [ParsedRule] = []
    for (key, value) in o.pairs {
        switch value.storage {
        case .undefined, .null, .bool(false): continue
        case .bool(true): out.append(ParsedRule(type: key))
        default: out.append(ParsedRule(type: key, arg: value))
        }
    }
    return out
}

/// lang-core validation.ts: validate. The first failing rule's message, or nil when every rule
/// passes. Unknown rule types are skipped. `pattern` runs on a bounded matcher (RegExpMatcher.swift).
public func validate(_ value: PropValue, _ rules: [ParsedRule]) -> String? {
    for rule in rules {
        guard let validator = builtInValidators[rule.type] else { continue }
        if let error = validator(value, rule.arg) { return error }
    }
    return nil
}

/// lang-core validation.ts: isEmpty (form fields stored as `{value, ...}` are unwrapped).
private func isEmptyValue(_ value: PropValue, rejectBlank: Bool = false) -> Bool {
    var v = value
    while true {
        switch v.storage {
        case .undefined, .null: return true
        case .string(let s): return rejectBlank ? trimJS(s.utf16[...]).isEmpty : s.isEmpty
        case .array(let a): return a.items.isEmpty
        case .object(let o):
            if let inner = o.get("value") { v = inner; continue }
            return o.keys.isEmpty
        default: return false
        }
    }
}

private func ruleNumber(_ arg: PropValue?) -> Double { (arg ?? .undefined).jsNumber() }

/// `^[^\s@]+@[^\s@]+\.[^\s@]+$`, compiled once.
private let emailPattern = JSRegExp(LangText(#"^[^\s@]+@[^\s@]+\.[^\s@]+$"#))!

/// lang-core validation.ts: builtInValidators.
let builtInValidators: [String: @Sendable (PropValue, PropValue?) -> String?] = [
    "required": { value, _ in
        if isEmptyValue(value, rejectBlank: true) { return "This field is required" }
        if let o = value.objectValue, !o.values.isEmpty,
           o.values.allSatisfy({ if case .bool = $0.storage { return true }; return false }),
           !o.values.contains(where: { $0.truthy }) { return "At least one option is required" }
        return nil
    },
    "email": { value, _ in
        if isEmptyValue(value) { return nil }
        guard let s = value.stringValue else { return "Please enter a valid email" }
        return emailPattern.test(s) == false ? "Please enter a valid email" : nil
    },
    "url": { value, _ in
        if isEmptyValue(value) { return nil }
        guard let s = value.stringValue else { return "Please enter a valid URL" }
        return isWhatwgURL(s.string) ? nil : "Please enter a valid URL"
    },
    "numeric": { value, _ in
        if isEmptyValue(value) { return nil }
        if case .number(let n) = value.storage, !n.isNaN { return nil }
        if let s = value.stringValue, !jsParseFloat(s).isNaN, !trimJS(s.utf16[...]).isEmpty { return nil }
        return "Must be a number"
    },
    "min": { value, arg in
        if isEmptyValue(value) { return nil }
        let n: Double
        if case .number(let x) = value.storage { n = x } else { n = jsParseFloat(value.jsString()) }
        if n.isNaN { return nil }
        let min = ruleNumber(arg)
        return n >= min ? nil : "Must be at least \(jsNumberString(min))"
    },
    "max": { value, arg in
        if isEmptyValue(value) { return nil }
        let n: Double
        if case .number(let x) = value.storage { n = x } else { n = jsParseFloat(value.jsString()) }
        if n.isNaN { return nil }
        let max = ruleNumber(arg)
        return n <= max ? nil : "Must be no more than \(jsNumberString(max))"
    },
    "minLength": { value, arg in
        if isEmptyValue(value) { return nil }
        guard let s = value.stringValue else { return nil }
        let min = ruleNumber(arg)
        return Double(s.utf16.count) >= min ? nil : "Must be at least \(jsNumberString(min)) characters"
    },
    "maxLength": { value, arg in
        if isEmptyValue(value) { return nil }
        guard let s = value.stringValue else { return nil }
        let max = ruleNumber(arg)
        return Double(s.utf16.count) <= max ? nil : "Must be no more than \(jsNumberString(max)) characters"
    },
    "pattern": { value, arg in
        if isEmptyValue(value) { return nil }
        guard let s = value.stringValue, let p = arg?.stringValue else { return nil }
        // A pattern JavaScript rejects passes (lang-core's catch); so does an exhausted step budget.
        guard let regex = JSRegExp(p) else { return nil }
        return regex.test(s) == false ? "Invalid format" : nil
    },
]

/// `new URL(value)` succeeds (WHATWG), approximated with Foundation: a scheme, a parseable URL, and a
/// host for http, https and ftp (documented deviation).
private func isWhatwgURL(_ raw: String) -> Bool {
    let s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        .replacingOccurrences(of: "\t", with: "").replacingOccurrences(of: "\n", with: "").replacingOccurrences(of: "\r", with: "")
    let u = Array(s.utf16)
    guard let first = u.first, isAlphaUnit(first), first != 95 else { return false }
    var i = 1
    while i < u.count && ((isWordUnit(u[i]) && u[i] != 95) || u[i] == 43 || u[i] == 46 || u[i] == 45) { i += 1 }
    guard i < u.count, u[i] == 58, let url = URL(string: s), let scheme = url.scheme else { return false }
    if ["http", "https", "ftp"].contains(scheme.lowercased()) && (url.host ?? "").isEmpty { return false }
    return true
}

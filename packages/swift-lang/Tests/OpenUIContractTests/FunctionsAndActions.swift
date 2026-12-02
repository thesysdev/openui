// The scenarios' library functions (fnSource ported by hand) and actions, and the tool
// behaviours of scenarios.json `tools` (returns / fnSource / throws / failCalls / delays).
#if os(macOS)
import Foundation
@testable import OpenUI
import SwiftUI
@testable import OpenUILang

struct Kaput: Error, LocalizedError { var errorDescription: String? { "kaput" } }

/// Join amount and currency.
@OpenUIName("FormatPrice")
@OpenUIFunction
struct F_FormatPrice {
    var amount: Double
    var currency: String
    nonisolated func callAsFunction() -> String {
        CFunctions.record("FormatPrice", [("amount", amount), ("currency", currency)])
        return "\(currency) \(jsNumber(amount))"
    }
}

/// Maybe
@OpenUIName("Maybe")
@OpenUIFunction
struct F_Maybe {
    var x: Double
    nonisolated func callAsFunction() -> String? {
        CFunctions.record("Maybe", [("x", x)])
        return x > 0 ? "pos" : nil
    }
}

@OpenUIModel(.inline)
struct F_SplitResult { var first: String; var last: String }

/// Split
@OpenUIName("Split")
@OpenUIFunction
struct F_Split {
    var full: String
    nonisolated func callAsFunction() -> F_SplitResult {
        CFunctions.record("Split", [("full", full)])
        let parts = full.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
        return F_SplitResult(first: parts.first ?? "", last: parts.count > 1 ? parts[1] : "")
    }
}

@OpenUIModel
enum F_PickResult { case number(Double); case string(String) }

/// Pick
@OpenUIName("Pick")
@OpenUIFunction
struct F_Pick {
    var i: Double
    nonisolated func callAsFunction() -> F_PickResult {
        CFunctions.record("Pick", [("i", i)])
        return i == 0 ? .number(7) : .string("seven")
    }
}

/// Bad (react returns the number 42 for a string result; a Swift `-> String` cannot).
@OpenUIName("Bad")
@OpenUIFunction
struct F_Bad {
    nonisolated func callAsFunction() -> String {
        CFunctions.record("Bad", [])
        return "42"
    }
}

/// Double
@OpenUIName("Double")
@OpenUIFunction
struct F_Double {
    var x: Double
    nonisolated func callAsFunction() -> Double {
        CFunctions.record("Double", [("x", x)])
        return x * 2
    }
}

/// Greet
@OpenUIName("Greet")
@OpenUIFunction
struct F_Greet {
    var name: String
    var greeting: String?
    nonisolated func callAsFunction() -> String {
        CFunctions.record("Greet", [("name", name)] + (greeting.map { [("greeting", $0 as Any)] } ?? []))
        return "\(greeting ?? "Hello"), \(name)"
    }
}

/// Boom
@OpenUIName("Boom")
@OpenUIFunction
struct F_BoomS {
    var x: String
    nonisolated func callAsFunction() throws -> String {
        CFunctions.record("Boom", [("x", x)])
        throw Kaput()
    }
}

/// Boom
@OpenUIName("Boom")
@OpenUIFunction
struct F_BoomN {
    var x: Double
    nonisolated func callAsFunction() throws -> String {
        CFunctions.record("Boom", [("x", x)])
        throw Kaput()
    }
}

/// Copy a text.
@OpenUIName("CopyToClipboard")
@OpenUIAction
struct A_CopyToClipboardDescribed { var text: String }

/// CopyToClipboard
@OpenUIName("CopyToClipboard")
@OpenUIAction
struct A_CopyToClipboard { var text: String }

/// Track
@OpenUIName("Track")
@OpenUIAction
struct A_Track { var event: String }

// MARK: Tools

struct ToolFailure: Error, LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

/// `${x}` of a JavaScript template literal.
func jsTemplate(_ v: OpenUIValue?) -> String {
    guard let v, !v.isUndefined else { return "undefined" }
    return v.displayString
}

/// The fnSource bodies of scenarios.json tools, `(args, call) => value`.
let toolFunctions: [String: @Sendable (OpenUIValue, Int) -> OpenUIValue] = [
    "(a, call) => ({ t: call })": { _, c in .object(["t": .number(Double(c))]) },
    "(a) => ({ saved: a.n })": { a, _ in
        guard let n = a[key: "n"], !n.isUndefined else { return .object([:]) }
        return .object(["saved": n])
    },
    "(a) => ({ rows: [{ label: `${a.from}-1` }, { label: `${a.from}-2` }] })": { a, _ in
        .object(["rows": .array([.object(["label": .string("\(jsTemplate(a[key: "from"]))-1")]),
                                 .object(["label": .string("\(jsTemplate(a[key: "from"]))-2")])])])
    },
    "(a) => ({ t: `${a.city}:20` })": { a, _ in .object(["t": .string("\(jsTemplate(a[key: "city"])):20")]) },
    "(a) => ({ v: a.offset })": { a, _ in
        guard let o = a[key: "offset"], !o.isUndefined else { return .object([:]) }
        return .object(["v": o])
    },
    "(a) => ({ v: `for ${a.n}` })": { a, _ in .object(["v": .string("for \(jsTemplate(a[key: "n"]))")]) },
    "(a) => ({ n: a.uid === \"u7\" ? 3 : 0 })": { a, _ in .object(["n": .number(a[key: "uid"]?.stringValue == "u7" ? 3 : 0)]) },
    "(a, call) => ({ call })": { _, c in .object(["call": .number(Double(c))]) },
    "(a, call) => ({ v: `call ${call}` })": { _, c in .object(["v": .string("call \(c)")]) },
    "(a, call) => ({ n: call })": { _, c in .object(["n": .number(Double(c))]) },
    "(a) => ({ v: `n${a.n}` })": { a, _ in .object(["v": .string("n\(jsTemplate(a[key: "n"]))")]) },
    "(a, c) => ({ v: `c${c}` })": { _, c in .object(["v": .string("c\(c)")]) },
    "(a) => ({ n: a.filter.status === \"open\" ? 3 : 7, page: a.page })": { a, _ in
        var pairs: [(String, OpenUIValue)] = [("n", .number(a[key: "filter"]?[key: "status"]?.stringValue == "open" ? 3 : 7))]
        if let p = a[key: "page"], !p.isUndefined { pairs.append(("page", p)) }
        return .record(pairs)
    },
    "(a, c) => ({ v: `k${a.k}c${c}` })": { a, c in .object(["v": .string("k\(jsTemplate(a[key: "k"]))c\(c)")]) },
]

/// Per-tool call counters of one tool set (react `buildTools`: a new set counts from 1 again).
@MainActor final class ToolCounters {
    var calls: [String: Int] = [:]
}

/// A scenario's tools as an `OpenUITools` provider recording every call and result.
@MainActor func buildTools(_ spec: [String: Any], scale: Double) -> OpenUITools {
    let counters = ToolCounters()
    var map: [String: @Sendable (OpenUIValue) async throws -> OpenUIValue] = [:]
    for (name, raw) in spec {
        let t = raw as? [String: Any] ?? [:]
        let returns = t["returns"]
        let fnSource = (returns as? [String: Any])?["fnSource"] as? String
        let staticValue: OpenUIValue? = (fnSource == nil && returns != nil) ? jsonValue(returns!) : nil
        let fn = fnSource.flatMap { toolFunctions[$0] }
        let throwsMessage = t["throws"] as? String
        let failCalls = t["failCalls"] as? [Int]
        let delays = t["delays"] as? [Int]
        let delayMs = t["delayMs"] as? Int ?? 0
        if fnSource != nil && fn == nil { fatalError("tool fnSource not ported: \(fnSource!)") }
        map[name] = { args in
            let call = await MainActor.run { () -> Int in
                counters.calls[name, default: 0] += 1
                let call = counters.calls[name]!
                CRec.record("toolCall", ["tool": name, "call": call, "args": cplain(cvalue(args))])
                return call
            }
            let delay = delays.map { call - 1 < $0.count ? $0[call - 1] : 0 } ?? delayMs
            if delay > 0 { try? await Task.sleep(nanoseconds: UInt64(Double(delay) * scale * 1_000_000)) }
            let fails = failCalls.map { $0.contains(call) } ?? (throwsMessage != nil)
            if fails {
                let message = throwsMessage ?? "failed"
                await MainActor.run { CRec.record("toolResult", ["tool": name, "call": call, "ok": false, "error": message]) }
                throw ToolFailure(message: message)
            }
            let value = fn.map { $0(args, call) } ?? staticValue ?? .null
            await MainActor.run { CRec.record("toolResult", ["tool": name, "call": call, "ok": true, "value": cplain(cvalue(value))]) }
            return value
        }
    }
    return OpenUITools(map)
}
#endif

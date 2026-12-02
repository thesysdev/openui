// The DevX contract suite (contract/PORTING.md): every scenario of scenarios.json runs through
// OpenUIView and is compared with react-lang 1.2's capture. Verdicts:
// - PASS: every observation equals react's.
// - FAIL: native differs from react (an XCTest failure listing the differences).
// - INTENDED-DIFF: native differs from react only where an owner verdict keeps it on purpose
//   (FIX-ROUND-1.md; `intendedDiffs` pins each difference exactly, Compare.swift tags verdict f).
//   A pinned difference that is no longer seen fails, so a pin never outlives the behaviour.
// - N/A: cannot apply natively (`notApplicable` says why).
// The contract is read from OPENUI_CONTRACT_DIR (default below); the suite skips when it is missing.
// A JSON report of every verdict goes to OPENUI_CONTRACT_REPORT (default: a temporary file).
#if os(macOS)
import AppKit
import Foundation
@testable import OpenUI
@testable import OpenUILang
import XCTest

let defaultContractDir =
    "/private/tmp/claude-501/-Users-andhakanoon-thesys-managed-openui/cc697a54-1ac4-421b-946f-f65b313e19cc/scratchpad/contract"

/// Scenarios that cannot apply natively.
let notApplicable: [String: String] = [
    "errors-render-error": "a SwiftUI view cannot throw while rendering (README: no render-error)",
    "functions-wrong-return-type": "a Swift `-> String` function cannot return the number 42 (react returns it unchecked)",
]

/// Differences kept on purpose (FIX-ROUND-1.md owner verdicts a-l; "typed (keep native)" is the
/// verdict on other typed-language quirks; "documented" the two pinned outside the round). Each line is
/// the exact difference the suite prints: the scenario expects native behaviour there.
let intendedDiffs: [String: (verdict: String, reason: String, diffs: [String])] = [
    "actions-plain-list-not-action": ("typed (keep native)", "a plain list is not an action plan: the typed action prop is nil and the list is a type-mismatch", [
        "props [1:mount] Button.action: react [{\"$action\":[{\"target\":\"$a\",\"type\":\"set\"}]},{\"$action\":[{\"message\":\"y\",\"type\":\"continue_conversation\"}]}] | swift null",
        "props [2:press Button] Button.action: react [{\"$action\":[{\"target\":\"$a\",\"type\":\"set\"}]},{\"$action\":[{\"message\":\"y\",\"type\":\"continue_conversation\"}]}] | swift null",
        "onError codes: react \"[[]]\" | swift \"[[\\\"type-mismatch\\\"]]\"",
    ]),
    "bindings-wrong-type-var": ("typed (keep native)", "a typed binding reads only values of its type", [
        "value [1:mount] Stepper: react \"\\\"abc\\\"\" | swift \"0\"",
    ]),
    "children-exact-type-wrong-child": ("typed (keep native)", "a wrong child in a typed slot is dropped", [
        "text [1:mount]: react \"axb\" | swift \"ab\"",
        "tree [1:mount]: react \"List@root{items=[Item{label=\\\"a\\\"},Other{x=\\\"x\\\"},Item{label=\\\"b\\\"}]}\" | swift \"List@root{items=[Item{label=\\\"a\\\"},Item{label=\\\"b\\\"}]}\"",
    ]),
    "children-single-component-slot": ("typed (keep native)", "a wrong child in a typed slot is dropped", [
        "text [1:mount]: react \"Hwithdataother compother\" | swift \"Hwithdataother\"",
        "tree [1:mount]: react \"Stack@root{children=[Card@a{body=\\\"with\\\",header=[Header{title=\\\"H\\\"}]},Card@b{body=\\\"data\\\"},Card@c{body=\\\"other\\\",header=[Text{text=\\\"other comp\\\"}]}]}\" | swift \"Stack@root{children=[Card@a{body=\\\"with\\\",header=[Header{title=\\\"H\\\"}]},Card@b{body=\\\"data\\\"},Card@c{body=\\\"other\\\"}]}\"",
    ]),
    "children-tool-result-shaped-like-component": ("c", "tool data shaped like a component stays data", [
        "text [1:mount]: react \"INJECTED\" | swift \"\"",
        "props [1:mount] Show.value: react {\"$component\":\"Text\"} | swift {\"partial\":false,\"props\":{\"text\":\"INJECTED\"},\"type\":\"element\",\"typeName\":\"Text\"}",
        "toolResults: react [{\"ok\":true,\"tool\":\"get_node\",\"value\":{\"node\":{\"$component\":\"Text\"}}}] | swift [{\"ok\":true,\"tool\":\"get_node\",\"value\":{\"node\":{\"partial\":false,\"props\":{\"text\":\"INJECTED\"},\"type\":\"element\",\"typeName\":\"Text\"}}}]",
    ]),
    "edit-form-renamed": ("l", "a renamed form's old stored values are dropped; the press sends the new form's empty values (g)", [
        "onAction: react [{\"formName\":\"contact2\",\"formState\":{\"contact\":{\"email\":{\"value\":\"a@b.co\"}}},\"humanFriendlyMessage\":\"S\",\"params\":{},\"type\":\"continue_conversation\"}] | swift [{\"formName\":\"contact2\",\"formState\":{},\"humanFriendlyMessage\":\"S\",\"params\":{},\"type\":\"continue_conversation\"}]",
    ]),
    "forms-hidden-field-not-validated": ("g", "an untouched form submits only its own (empty) values, never the page state", [
        "onAction: react [{\"formName\":\"f\",\"formState\":{\"$show\":false},\"humanFriendlyMessage\":\"S\",\"params\":{},\"type\":\"continue_conversation\"}] | swift [{\"formName\":\"f\",\"formState\":{},\"humanFriendlyMessage\":\"S\",\"params\":{},\"type\":\"continue_conversation\"}]",
    ]),
    "forms-literal-value-not-stored": ("h", "a field's literal starting value that is shown is submitted", [
        "onAction: react [{\"formName\":\"contact\",\"formState\":{},\"humanFriendlyMessage\":\"Sent\",\"params\":{},\"type\":\"continue_conversation\"}] | swift [{\"formName\":\"contact\",\"formState\":{\"contact\":{\"name\":{\"value\":\"Ann\"}}},\"humanFriendlyMessage\":\"Sent\",\"params\":{},\"type\":\"continue_conversation\"}]",
    ]),
    "forms-secondary-and-set-only-skip-validation": ("g", "an untouched form submits only its own (empty) values, never the page state", [
        "onAction: react [{\"formName\":\"f\",\"formState\":{\"$n\":0},\"humanFriendlyMessage\":\"sec\",\"params\":{},\"type\":\"continue_conversation\"}] | swift [{\"formName\":\"f\",\"formState\":{},\"humanFriendlyMessage\":\"sec\",\"params\":{},\"type\":\"continue_conversation\"}]",
    ]),
    "forms-var-bound-field": ("g", "an untouched form submits only its own (empty) values, never the page state", [
        "onAction: react [{\"formName\":\"f\",\"formState\":{\"$email\":\"a@b.co\"},\"humanFriendlyMessage\":\"S\",\"params\":{},\"type\":\"continue_conversation\"}] | swift [{\"formName\":\"f\",\"formState\":{},\"humanFriendlyMessage\":\"S\",\"params\":{},\"type\":\"continue_conversation\"}]",
    ]),
    "functions-throwing-required-prop": ("typed (keep native)", "a required prop whose function throws drops the component", [
        "tree [1:mount]: react \"Stack@root{children=[Text{},Text{text=\\\"after\\\"}]}\" | swift \"Stack@root{children=[Text{text=\\\"after\\\"}]}\"",
    ]),
    "loading-while-streaming": ("typed (keep native)", "a required prop that reads null (the query has not run while streaming) drops the component", [
        "tree [2:chunk \"root = Stack([Probe(), Text(q.…\"]: react \"Stack@root{children=[Probe{loading=\\\"false\\\",streaming=\\\"true\\\"},Text{}]}\" | swift \"Stack@root{children=[Probe{loading=\\\"false\\\",streaming=\\\"true\\\"}]}\"",
    ]),
    "merge-malformed-patch": ("j", "an incomplete patch statement is skipped, not merged", [
        "output: react \"$n = 1\\ntitle = Text(\\\"Bro\\nlist = Stack([Text(\\\"a\\\"), Text(\\\"b\\\")])\\nroot = Stack([title, list])\" | swift \"$n = 1\\ntitle = Text(\\\"Old\\\")\\nlist = Stack([Text(\\\"a\\\"), Text(\\\"b\\\")])\\nroot = Stack([title, list])\"",
    ]),
    "props-inline-object": ("typed (keep native)", "an inline object keeps only its declared keys", [
        "props [1:mount] Card@c.image: react {\"alt\":\"C\",\"extra\":1,\"src\":\"c.png\"} | swift {\"alt\":\"C\",\"src\":\"c.png\"}",
    ]),
    "props-integer-fraction": ("b", "an Int prop given 2.6 rounds to 3 with a type-mismatch warning", [
        "text [1:mount]: react \"A2.6\" | swift \"A3\"",
        "tree [1:mount]: react \"Card@root{stars=\\\"2.6\\\",title=\\\"A\\\"}\" | swift \"Card@root{stars=\\\"3\\\",title=\\\"A\\\"}\"",
        "onError codes: react \"[[]]\" | swift \"[[],[\\\"type-mismatch\\\"]]\"",
    ]),
    "props-number-array-with-null": ("documented", "a typed [Double] cannot hold null (declare [Double?])", [
        "props [1:mount] Chart@root.values: react [1,null,3] | swift [1,3]",
    ]),
    "props-record": ("typed (keep native)", "record values are checked; a value of another type is left out", [
        "props [1:mount] Card@b.flags: react {\"x\":1} | swift {}",
    ]),
    "props-runtime-number-to-string": ("d", "runtime values reach a String prop as JavaScript String(x)", [
        "props [1:mount] Card.note: react true | swift \"true\"",
        "props [1:mount] Card.title: react 42 | swift \"42\"",
        "props [1:mount] Text.text: react 42 | swift \"42\"",
    ]),
    "props-runtime-string-to-number": ("typed (keep native)", "a runtime string is not converted to a number; the required prop drops the component", [
        "text [1:mount]: react \"A12\" | swift \"\"",
        "tree [1:mount]: react \"Card@root{count=\\\"12\\\",title=\\\"A\\\"}\" | swift \"\"",
    ]),
    "reactive-binding-and-field-different-types": ("typed (keep native)", "a typed binding reads only values of its type", [
        "value [1:mount] Field: react \"1\" | swift \"null\"",
        "value [2:type Field \"abc\"] Stepper: react \"\\\"abc\\\"\" | swift \"0\"",
        "value [3:set Stepper 3] Field: react \"3\" | swift \"null\"",
    ]),
    "streaming-enum-checked-at-end": ("documented", "a typed enum cannot hold a partial value while streaming", [
        "text [1:chunk \"root = Stack([Badge(\\\"in\"]: react \"in\" | swift \"\"",
        "tree [1:chunk \"root = Stack([Badge(\\\"in\"]: react \"Stack@root{children=[Badge{tone=\\\"in\\\"}]}\" | swift \"Stack@root{}\"",
    ]),
    "tools-not-run-while-streaming": ("typed (keep native)", "a required prop that reads null (the query has not run while streaming) drops the component", [
        "tree [2:chunk \"root = Text(q.v)\\n\"]: react \"Text@root{}\" | swift \"\"",
    ]),
    "unions-components-list": ("typed (keep native)", "a wrong child in a typed slot is dropped", [
        "text [1:mount]: react \"tio\" | swift \"ti\"",
        "tree [1:mount]: react \"Bar@root{items=[Text{text=\\\"t\\\"},Icon{name=\\\"i\\\"},Other{x=\\\"o\\\"}]}\" | swift \"Bar@root{items=[Text{text=\\\"t\\\"},Icon{name=\\\"i\\\"}]}\"",
    ]),
    "unions-literal-or-number": ("a", "a value fitting no union case is type-mismatch and dropped", [
        "text [1:mount]: react \"auto120wide\" | swift \"auto120\"",
        "tree [1:mount]: react \"Stack@root{children=[Width{w=\\\"auto\\\"},Width{w=\\\"120\\\"},Width{w=\\\"wide\\\"}]}\" | swift \"Stack@root{children=[Width{w=\\\"auto\\\"},Width{w=\\\"120\\\"}]}\"",
        "onError codes: react \"[[]]\" | swift \"[[\\\"type-mismatch\\\"]]\"",
    ]),
    "unions-object-or-string": ("a", "a value fitting no union case is type-mismatch and dropped", [
        "tree [1:mount]: react \"Stack@root{children=[Avatar{},Avatar{image=\\\"b.png\\\"},Avatar{}]}\" | swift \"Stack@root{children=[Avatar{},Avatar{image=\\\"b.png\\\"}]}\"",
        "onError codes: react \"[[]]\" | swift \"[[\\\"type-mismatch\\\"]]\"",
    ]),
    "unions-overlapping-objects": ("typed (keep native)", "an object union decodes as the first case that fits", [
        "props [1:mount] Val@root.v: react {\"a\":\"x\",\"b\":1} | swift {\"a\":\"x\"}",
    ]),
    "unions-string-or-component": ("a", "a number given to a union with a string case becomes text", [
        "props [1:mount] Row.leading: react 5 | swift \"5\"",
    ]),
]

/// Values a typed native component cannot hold, read in react's capture as the native test writes
/// them: a Bool field (`Toggle`, `reactive(z.boolean())`) typed "yes" in react is set to true.
let reactRewrites: [String: [(String, String)]] = [
    "forms-own-form-statement-id-field": [(#"\"yes\""#, "true"), (#""yes""#, "true")],
]

@MainActor
final class Contract {
    static let shared = Contract()
    let dir: String
    let scenarios: [[String: Any]]
    var report: [[String: Any]] = []

    private init() {
        dir = ProcessInfo.processInfo.environment["OPENUI_CONTRACT_DIR"] ?? defaultContractDir
        let data = FileManager.default.contents(atPath: dir + "/scenarios.json")
        scenarios = data.flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] }?["scenarios"] as? [[String: Any]] ?? []
    }

    func react(_ id: String) -> [String: Any]? {
        guard var text = FileManager.default.contents(atPath: "\(dir)/react/\(id).json").map({ String(decoding: $0, as: UTF8.self) })
        else { return nil }
        for (from, to) in reactRewrites[id] ?? [] { text = text.replacingOccurrences(of: from, with: to) }
        return try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any]
    }

    func writeReport() {
        let path = ProcessInfo.processInfo.environment["OPENUI_CONTRACT_REPORT"]
            ?? (NSTemporaryDirectory() as NSString).appendingPathComponent("openui-contract-swift.json")
        let data = try! JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys])
        FileManager.default.createFile(atPath: path, contents: data)
    }
}

@MainActor
final class ContractTests: XCTestCase {
    func run(area: String) throws {
        let contract = Contract.shared
        guard !contract.scenarios.isEmpty else { throw XCTSkip("no contract at \(contract.dir) (set OPENUI_CONTRACT_DIR)") }
        let only = ProcessInfo.processInfo.environment["OPENUI_CONTRACT_ONLY"]
        var counts: [String: Int] = [:]
        for scn in contract.scenarios where scn["area"] as? String == area {
            let id = scn["id"] as! String
            if let only, !id.contains(only) { continue }
            guard let react = contract.react(id) else { XCTFail("\(id): no react capture"); continue }
            let (verdict, diffs, note) = evaluate(scn, react)
            counts[verdict, default: 0] += 1
            contract.report.removeAll { $0["id"] as? String == id }
            contract.report.append(["id": id, "area": area, "verdict": verdict, "diffs": diffs, "note": note])
            let line = "[\(verdict)] \(id)" + (note.isEmpty ? "" : " — \(note)") + diffs.map { "\n    " + $0 }.joined()
            print(line)
            if verdict == "FAIL" { XCTFail(line) }
        }
        contract.writeReport()
        print("AREA \(area): " + ["PASS", "INTENDED-DIFF", "FAIL", "N/A"].map { "\($0) \(counts[$0] ?? 0)" }.joined(separator: ", "))
    }

    func evaluate(_ scn: [String: Any], _ react: [String: Any]) -> (String, [String], String) {
        let id = scn["id"] as! String
        var c = Comparison()
        if let merge = scn["merge"] as? [String: Any] {
            let existing = merge["existing"] as! String, patch = merge["patch"] as! String
            let out = mergeStatements(LangText(existing), LangText(patch), rootId: merge["rootId"] as? String ?? "root").string
            if let threw = react["threw"] { c.add("output", "threw: \(threw)", out) }
            else if let expected = react["output"] as? String, expected != out { c.add("output", expected, out) }
        } else {
            let library: OpenUILibrary
            do {
                library = try ContractLibraries.all[id]!()
            } catch {
                return ("FAIL", ["library: \(error)"], "")
            }
            let keys = Set(scn["observationKeys"] as? [String] ?? [])
            compareSpec(react, library, keys: keys, into: &c)
            let native = ScenarioRunner(scn, library: library).run()
            let rSteps = react["steps"] as? [[String: Any]] ?? []
            let hasModels = (scn["library"] as? [String: Any]).map { lib in
                (lib["components"] as? [[String: Any]] ?? []).contains { modelTypes.contains($0["name"] as? String ?? "") }
            } ?? false
            if rSteps.count != native.steps.count { c.add("steps", rSteps.count, native.steps.count) }
            for (i, (r, s)) in zip(rSteps, native.steps).enumerated() {
                compareStep(i, r, s, scn: scn, hasModels: hasModels, into: &c)
                // A native press returns nothing ("blocked: form invalid" and "plan started" are seen
                // through the events); compare the results the harness itself decides.
                let decided = { (x: String) in x.hasPrefix("ignored") || x.hasPrefix("target not found") || x.hasPrefix("no ") || x.hasPrefix("native:") }
                if let rr = r["result"] as? String, let sr = s.result, rr != sr, decided(rr) || decided(sr),
                   r["input"].map({ ($0 as? [String: Any])?["edit"] == nil }) ?? true {
                    c.add("result [\(r["step"] ?? i)]", rr, sr)
                }
            }
            compareEvents(react, native, keys: keys, into: &c)
        }
        if let reason = notApplicable[id] { return ("N/A", c.diffs, reason) }
        var diffs = c.diffs
        var note = ""
        if let pin = intendedDiffs[id] {
            let prefix = intendedPrefix(pin.verdict)
            let missing = pin.diffs.filter { !diffs.contains($0) }
            diffs = diffs.map { pin.diffs.contains($0) ? prefix + $0 : $0 }
            diffs += missing.map { "pinned difference (\(pin.verdict)) no longer seen: " + $0 }
            note = prefix + pin.reason
        }
        let real = diffs.filter { !$0.hasPrefix("differs from react on purpose") }
        if !real.isEmpty { return ("FAIL", diffs, note) }
        if diffs.isEmpty { return ("PASS", [], "") }
        if note.isEmpty {
            let verdicts = Set(diffs.compactMap { $0.split(separator: ":").dropFirst().first.map { $0.trimmingCharacters(in: .whitespaces) } })
            note = "differs from react on purpose: " + verdicts.sorted().joined(separator: ", ")
        }
        return ("INTENDED-DIFF", diffs, note)
    }

    func testComponentsAndProps() throws { try run(area: "components & props") }
    func testChildren() throws { try run(area: "children") }
    func testUnions() throws { try run(area: "unions") }
    func testModels() throws { try run(area: "models") }
    func testTwoWayBindings() throws { try run(area: "two-way bindings") }
    func testForms() throws { try run(area: "forms") }
    func testActions() throws { try run(area: "actions") }
    func testFunctions() throws { try run(area: "functions") }
    func testTools() throws { try run(area: "tools") }
    func testStreaming() throws { try run(area: "streaming") }
    func testQueryLoading() throws { try run(area: "query loading") }
    func testOnError() throws { try run(area: "onError") }
    func testSavedState() throws { try run(area: "saved state") }
    func testReactiveVariables() throws { try run(area: "reactive variables") }
    func testMergeStatements() throws { try run(area: "incremental editing: mergeStatements") }
    func testIncrementalEditingRuntime() throws { try run(area: "incremental editing: runtime") }
}
#endif

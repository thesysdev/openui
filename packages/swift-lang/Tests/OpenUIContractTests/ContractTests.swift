// The DevX contract suite (contract/PORTING.md): every scenario of scenarios.json runs through
// OpenUIView and is compared with react-lang 1.2's capture. Verdicts:
// - PASS: every observation equals react's.
// - FAIL: native differs from react (an XCTest failure listing the differences).
// - QUIRK: a scenario of CATALOG.md's "What react-lang 1.2 actually does that a port might not
//   expect" list; native's behaviour is recorded (equal or not), the owner decides whether to copy.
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
    let quirks: Set<String>
    var report: [[String: Any]] = []

    private init() {
        dir = ProcessInfo.processInfo.environment["OPENUI_CONTRACT_DIR"] ?? defaultContractDir
        let data = FileManager.default.contents(atPath: dir + "/scenarios.json")
        scenarios = data.flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] }?["scenarios"] as? [[String: Any]] ?? []
        // The ids named in CATALOG.md's list of surprising react behaviours.
        var ids = Set<String>()
        if let catalog = try? String(contentsOfFile: dir + "/CATALOG.md", encoding: .utf8),
           let start = catalog.range(of: "## What react-lang"), let end = catalog.range(of: "\n## ", range: start.upperBound..<catalog.endIndex) {
            let section = String(catalog[start.upperBound..<end.lowerBound])
            let regex = try! NSRegularExpression(pattern: "`([a-z]+(?:-[a-z0-9]+)+)`")
            for m in regex.matches(in: section, range: NSRange(section.startIndex..., in: section)) {
                ids.insert(String(section[Range(m.range(at: 1), in: section)!]))
            }
        }
        let known = Set(scenarios.compactMap { $0["id"] as? String })
        quirks = ids.intersection(known)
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
        print("AREA \(area): " + ["PASS", "FAIL", "QUIRK", "N/A"].map { "\($0) \(counts[$0] ?? 0)" }.joined(separator: ", "))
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
        if Contract.shared.quirks.contains(id) {
            return ("QUIRK", c.diffs, c.diffs.isEmpty ? "native matches react" : "native differs from react")
        }
        return (c.diffs.isEmpty ? "PASS" : "FAIL", c.diffs, "")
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

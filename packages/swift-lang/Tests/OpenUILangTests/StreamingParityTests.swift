// The streaming parser against lang-core: LangCore/streaming-reference.mjs runs lang-core's
// streaming parser at test time over a short list of programs, one UTF-16 code unit at a time, and
// prints a hash of every prefix's projected result plus the finished result in full. This test streams
// the same programs through `Library.stream()` and compares each prefix and the finished result.
// It skips when node or a built lang-core is missing.
import CryptoKit
import Foundation
@testable import OpenUILang
import XCTest

final class StreamingParityTests: XCTestCase {
    /// Programs known to differ from lang-core, each with the difference. In both, lang-core's streamed
    /// result differs from its own one-shot parse (`createParser().parse`) of the same text, and the Swift
    /// stream returns the one-shot result. The test fails if one of them stops differing.
    static let knownDifferences: [String: String] = [
        // "x = [1)\nr": lang-core's stream says incomplete false once a statement follows the mismatched
        // closer (its one-shot parse, and Swift, say true).
        "mismatched-closer-then-statement": "meta.incomplete after a mismatched closer",
        // "a = 1\na = 2\n": lang-core's stream counts both definitions of `a` (statementCount 2; its
        // one-shot parse, and Swift, count 1).
        "redefined": "meta.statementCount counts a redefined name twice",
    ]

    func testEveryPrefixOfEveryProgramMatchesLangCore() throws {
        let reference = try Reference.locate()
        let output = try reference.run([])
        let fixture = try PropValue(json: LangText(utf16: Array(String(decoding: output, as: UTF8.self).utf16)))
        guard case .object(let root) = fixture.kind, case .object(let spec)? = root["spec"]?.kind,
              case .array(let programs)? = root["programs"]?.kind else {
            return XCTFail("unexpected reference output")
        }
        let langCore = root["langCore"]?.toJSString().string ?? ""
        XCTAssert(["1.2.", "1.3.", "1.4."].contains(where: langCore.hasPrefix), "lang-core 1.2, 1.3 or 1.4 expected, found \(langCore)")
        let library = try Library(json: PropValue(.object(spec)).json())

        var prefixes = 0
        var differences: [String] = []
        var known = Set<String>()
        for program in programs.items {
            guard case .object(let p) = program.kind, case .string(let name)? = p["name"]?.kind,
                  case .string(let source)? = p["source"]?.kind, case .array(let hashes)? = p["hashes"]?.kind,
                  case .string(let finish)? = p["finish"]?.kind else {
                return XCTFail("unexpected program in the reference output")
            }
            XCTAssertEqual(hashes.count, source.utf16.count, name.string)
            let expectedToDiffer = Self.knownDifferences[name.string] != nil
            var stream = library.stream()
            var reported = false
            for (i, unit) in source.utf16.enumerated() {
                let ours = project(stream.push(LangText(utf16: [unit])))
                prefixes += 1
                if !reported, sha(ours) != hashes.items[i].toJSString().string {
                    reported = true
                    if expectedToDiffer { known.insert(name.string); continue }
                    let theirs = String(decoding: try reference.run(["--frame", name.string, String(i + 1)]), as: UTF8.self)
                    let prefix = String(decoding: source.utf16.prefix(i + 1), as: UTF16.self)
                    differences.append("\(name.string), prefix \(i + 1) of \(source.utf16.count) (\(jsonQuoted(prefix))):\n  ours:      \(ours)\n  lang-core: \(theirs)")
                }
            }
            let finished = project(stream.finish())
            if finished != finish.string, !expectedToDiffer {
                differences.append("\(name.string), finished:\n  ours:      \(finished)\n  lang-core: \(finish.string)")
            }
        }
        XCTAssertGreaterThan(prefixes, 3000)
        XCTAssertEqual(known, Set(Self.knownDifferences.keys), "a known difference no longer shows; remove it from knownDifferences")
        XCTAssertTrue(differences.isEmpty, "\(differences.count) difference(s) from lang-core (the first differing prefix of each program):\n\n" + differences.joined(separator: "\n\n"))
    }

    // ---- the projection (streaming-reference.mjs `project`) as JSON with sorted keys ----

    private func project(_ r: ParseResult) -> String {
        var root: PropValue = .null
        if let e = r.root {
            var pairs: [(String, PropValue)] = [("kind", .string("element")), ("typeName", .string(e.typeName))]
            if let s = e.statementId { pairs.append(("statementId", .string(s))) }
            pairs.append(("partial", .bool(e.partial)))
            pairs.append(("static", .bool(!e.hasDynamicProps)))
            if !e.hasDynamicProps { pairs.append(("json", PropValue(.element(e)))) }
            root = .record(pairs)
        } else if r.rootExpression != nil {
            root = .record([("kind", .string("expression"))])
        }
        let m = r.meta
        var unresolved: [String] = []
        for name in m.unresolved where !unresolved.contains(name) { unresolved.append(name) }
        let errors: [PropValue] = m.errors.map { e in
            var pairs: [(String, PropValue)] = [("code", .string(e.code.rawValue)), ("message", .string(e.message))]
            if let s = e.statementId { pairs.append(("statementId", .string(s))) }
            if let c = e.component { pairs.append(("component", .string(c))) }
            if let p = e.path, !p.isEmpty { pairs.append(("path", .string(p))) }
            if let s = e.severity { pairs.append(("severity", .string(s.rawValue))) }
            return .record(pairs)
        }
        let meta: PropValue = .record([
            ("incomplete", .bool(m.incomplete)), ("unresolved", .list(unresolved.map { .string($0) })),
            ("orphaned", .list(m.orphaned.map { .string($0) })), ("statementCount", .number(Double(m.statementCount))),
            ("errors", .list(errors)),
        ])
        let state: PropValue = .record(r.stateDeclarations.entries.map { ($0.key, $0.value.isAbsent ? .null : $0.value) })
        let projection: PropValue = .record([
            ("root", root), ("meta", meta), ("state", state),
            ("queries", .list(r.queryStatements.map { .string($0.statementId) })),
            ("mutations", .list(r.mutationStatements.map { .string($0.statementId) })),
        ])
        var out = ""
        canon(projection, &out)
        return out
    }

    /// JSON with sorted keys, after a JSON round trip (elements, plans and bindings become lang-core's
    /// objects; elements always carry hasDynamicProps).
    private func canon(_ value: PropValue, _ out: inout String) {
        let plain = (try? PropValue(json: value.json())) ?? .null
        write(plain, &out)
    }

    private func write(_ v: PropValue, _ out: inout String) {
        switch v.kind {
        case .null, .bool, .number, .string: out += v.json().string
        case .array(let a):
            out += "["
            for (i, x) in a.items.enumerated() { if i > 0 { out += "," }; write(x, &out) }
            out += "]"
        case .object(let o):
            let keys = o.keys.filter { !(o[$0]?.isAbsent ?? true) }.sorted { Array($0.utf16).lexicographicallyPrecedes(Array($1.utf16)) }
            out += "{"
            for (i, k) in keys.enumerated() {
                if i > 0 { out += "," }
                out += jsonQuoted(k) + ":"
                write(o[k]!, &out)
            }
            out += "}"
        case .element, .action, .binding: write((try? PropValue(json: v.json())) ?? .null, &out)
        }
    }

    private func sha(_ s: String) -> String {
        SHA256.hash(data: Data(s.utf8)).map { String(format: "%02x", $0) }.joined().prefix(16).description
    }
}

/// node and the lang-core package the reference script runs against.
private struct Reference {
    let node: String
    let script: String
    let langCore: String

    /// The lang-core folder: OPENUI_LANG_CORE, or this repository's packages/lang-core once
    /// `pnpm install` and its build ran.
    static func locate() throws -> Reference {
        let env = ProcessInfo.processInfo.environment
        let here = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        let script = here.appendingPathComponent("LangCore/streaming-reference.mjs").path
        let langCore = env["OPENUI_LANG_CORE"] ?? here.appendingPathComponent("../../../lang-core").standardized.path
        let fm = FileManager.default
        if env["OPENUI_LANG_CORE"] == nil,
           !fm.fileExists(atPath: langCore + "/node_modules") || !fm.fileExists(atPath: langCore + "/dist") {
            throw XCTSkip("lang-core is not installed and built at \(langCore) (pnpm install, pnpm --filter @openuidev/lang-core build, or set OPENUI_LANG_CORE)")
        }
        guard fm.fileExists(atPath: langCore + "/package.json") else {
            throw XCTSkip("lang-core is not at \(langCore) (set OPENUI_LANG_CORE)")
        }
        let paths = (env["PATH"] ?? "").split(separator: ":").map(String.init) + ["/opt/homebrew/bin", "/usr/local/bin"]
        guard let node = paths.map({ $0 + "/node" }).first(where: { fm.isExecutableFile(atPath: $0) }) else {
            throw XCTSkip("node is not installed")
        }
        return Reference(node: node, script: script, langCore: langCore)
    }

    func run(_ arguments: [String]) throws -> Data {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: node)
        process.arguments = [script, langCore] + arguments
        let out = Pipe(), err = Pipe()
        process.standardOutput = out
        process.standardError = err
        try process.run()
        let data = out.fileHandleForReading.readDataToEndOfFile()
        let errors = err.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        if process.terminationStatus != 0 {
            XCTFail("streaming-reference.mjs failed: \(String(decoding: errors, as: UTF8.self))")
        }
        return data
    }
}

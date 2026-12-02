// What the model sees: lang-core's system prompt, built from the Swift library's exported spec and
// `IntelligentUI.promptOptionsJSON`, equals upstream's (Fixtures/expected-prompt.txt, which
// Fixtures/reference.mjs writes from packages/libraries/intelligent-ui and its `promptOptions`,
// less YouTube, HtmlView and the rule clause naming HtmlView) byte for byte, once the three pieces
// of a line in `UpstreamDifferences.prompt` (SpecParityTests.swift) are exchanged. Runs
// Fixtures/prompt.mjs with node and this repository's react-lang, as swift-lang's
// SharedFixtureTests does; skips when either is missing.
import Foundation
import XCTest
@testable import OpenUIIntelligentUI

final class PromptTests: XCTestCase {
    func fixture(_ name: String) throws -> URL {
        try XCTUnwrap(Bundle.module.url(forResource: name, withExtension: nil, subdirectory: "Fixtures"))
    }

    /// The options are upstream's: bindings on, 19 rules, 3 examples (each a label, a blank line, a program).
    func testPromptOptionsAreUpstreams() throws {
        let options = IntelligentUI.promptOptions
        XCTAssertTrue(options.bindings)
        XCTAssertEqual(options.additionalRules.count, 19)
        XCTAssertEqual(options.examples.count, 3)
        XCTAssertTrue(options.examples[0].hasSuffix(":\n\n" + IntelligentUI.exampleShoppingList))
        XCTAssertTrue(IntelligentUI.exampleShoppingList.hasPrefix("root = Col([title, card])\n"))
        let decoded = try JSONDecoder().decode(IntelligentUIPromptOptions.self, from: Data(IntelligentUI.promptOptionsJSON.utf8))
        XCTAssertEqual(decoded, options)
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(IntelligentUI.promptOptionsJSON.utf8)) as? [String: Any])
        XCTAssertEqual(Set(object.keys), ["bindings", "additionalRules", "examples"])
    }

    /// lang-core's generateSystemPrompt (react-lang's, as reference.mjs runs it) on the exported spec
    /// and the exported options prints upstream's prompt, byte for byte, with the three documented
    /// pieces exchanged (`expectedPrompt`).
    func testPromptEqualsUpstream() throws {
        let env = ProcessInfo.processInfo.environment
        // This repository's packages/react-lang, once `pnpm install` and its build ran.
        let reactLang = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .appendingPathComponent("../../../../react-lang").standardized
        let oracle = env["OPENUI_REACT_LANG_PACKAGE_JSON"] ?? reactLang.appendingPathComponent("package.json").path
        if env["OPENUI_REACT_LANG_PACKAGE_JSON"] == nil,
           !FileManager.default.fileExists(atPath: reactLang.appendingPathComponent("node_modules").path)
            || !FileManager.default.fileExists(atPath: reactLang.appendingPathComponent("dist").path) {
            throw XCTSkip("react-lang is not installed and built at \(reactLang.path) (pnpm install, pnpm --filter @openuidev/react-lang build, or set OPENUI_REACT_LANG_PACKAGE_JSON)")
        }
        guard FileManager.default.fileExists(atPath: oracle) else {
            throw XCTSkip("react-lang is not at \(oracle) (set OPENUI_REACT_LANG_PACKAGE_JSON)")
        }
        let paths = (env["PATH"] ?? "").split(separator: ":").map(String.init)
            + ["/opt/homebrew/opt/node@24/bin", "/opt/homebrew/bin", "/usr/local/bin"]
        guard let node = paths.map({ $0 + "/node" }).first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else {
            throw XCTSkip("node is not installed")
        }

        let directory = FileManager.default.temporaryDirectory.appendingPathComponent("openui-intelligent-ui-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let specFile = directory.appendingPathComponent("spec.json")
        let optionsFile = directory.appendingPathComponent("prompt-options.json")
        try Data(IntelligentUI.library.specJSON.utf8).write(to: specFile)
        try Data(IntelligentUI.promptOptionsJSON.utf8).write(to: optionsFile)

        let process = Process()
        process.executableURL = URL(fileURLWithPath: node)
        process.arguments = [try fixture("prompt.mjs").path, specFile.path, optionsFile.path, oracle]
        let out = Pipe(), err = Pipe()
        process.standardOutput = out
        process.standardError = err
        try process.run()
        let prompt = out.fileHandleForReading.readDataToEndOfFile()
        let errors = err.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        XCTAssertEqual(process.terminationStatus, 0, String(decoding: errors, as: UTF8.self))
        let expected = try expectedPrompt()
        XCTAssertEqual(prompt, Data(expected.utf8), firstDifference(String(decoding: prompt, as: UTF8.self), expected))
    }

    /// The prompt this library must print: upstream's with each `UpstreamDifferences.prompt` piece
    /// exchanged. Each piece occurs exactly once in upstream's prompt.
    func expectedPrompt() throws -> String {
        var prompt = try String(contentsOf: fixture("expected-prompt.txt"), encoding: .utf8)
        XCTAssertEqual(UpstreamDifferences.prompt.count, 3)
        for line in UpstreamDifferences.prompt {
            XCTAssertEqual(prompt.components(separatedBy: line.upstream).count - 1, 1, "upstream's prompt has once: \(line.upstream)")
            XCTAssertFalse(prompt.contains(line.swift), line.swift)
            prompt = prompt.replacingOccurrences(of: line.upstream, with: line.swift)
        }
        return prompt
    }

    /// The differences from upstream's prompt are the documented ones and nothing else; this needs
    /// no node (testPromptEqualsUpstream prints the prompt itself and compares all of it).
    func testTheDocumentedPromptDifferencesAreInUpstreamsPrompt() throws {
        let upstream = try String(contentsOf: fixture("expected-prompt.txt"), encoding: .utf8)
        let expected = try expectedPrompt()
        let changed = zip(upstream.components(separatedBy: "\n"), expected.components(separatedBy: "\n")).filter { $0 != $1 }
        XCTAssertEqual(changed.count, 3)
        XCTAssertEqual(changed.map { String($0.1.prefix(8)) }, ["Popover(", "Chart(ty", "@Pivot(r"])
    }

    /// The first line that differs, both ways, for the failure message.
    func firstDifference(_ mine: String, _ theirs: String) -> String {
        let a = mine.components(separatedBy: "\n"), b = theirs.components(separatedBy: "\n")
        guard let line = zip(a, b).enumerated().first(where: { $0.element.0 != $0.element.1 })?.offset else {
            return "same lines up to line \(min(a.count, b.count)); \(a.count) lines here, \(b.count) upstream"
        }
        return "line \(line + 1) differs:\n  swift:    \(a[line])\n  upstream: \(b[line])"
    }
}

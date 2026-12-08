// The example programs (Fixtures/Examples/<Component>-<n>.oui, with `// title:` and `// note:`
// headers), at least one for each input; a few deliberately go beyond upstream's
// signatures. Each parses with no diagnostics, draws with no errors, mounts its root and mounts every
// component it names; together they name all 50 components.
#if os(macOS)
import Foundation
@testable import OpenUI
import OpenUILang
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class ExamplesTests: XCTestCase {
    /// Components that are parts of another, which reads their props and draws them itself, so
    /// they never mount on their own: the shapes and G inside an Svg (one Canvas). The test checks
    /// that their parent mounted instead.
    static let parts: [String: String] = [
        "Circle": "Svg", "Ellipse": "Svg", "Rect": "Svg", "Line": "Svg", "Path": "Svg", "Polyline": "Svg",
        "Polygon": "Svg", "SvgText": "Svg", "G": "Svg",
    ]

    /// Components a program names that are not drawn until a press, by file.
    static let notMountedUntilPressed: [String: Set<String>] = [
        // The panel's content, drawn when the trigger is clicked.
        "Popover-1": ["Title", "Caption"],
    ]

    /// Programs that go beyond upstream's signatures on purpose: chart types upstream's Chart
    /// does not have. The library is upstream's, so they report the
    /// mistake and draw no chart, as upstream does.
    static let beyondUpstream: [String: (errors: [String], notMounted: Set<String>)] = [
        "Chart-8": ([#"type-mismatch: field "/type" expects one of ["bar", "line", "area", "pie", "donut", "scatter"] but got "radar""#], ["Chart"]),
        "Chart-9": ([#"type-mismatch: field "/type" expects one of ["bar", "line", "area", "pie", "donut", "scatter"] but got "radial""#], ["Chart"]),
    ]

    /// Programs the runtime's typed props refuse where upstream draws them. Popover-1 is an
    /// example program with a lone component as a trigger (`Popover(Icon("info", "sm"), ...)`,
    /// which upstream's `renderSlot` draws): the slot is `string | Node[]`, so the runtime reports a
    /// type mismatch and that Popover, with its Icon, draws nothing (README, Differences from the TypeScript library).
    static let refusedByTheRuntime: [String: (errors: [String], notMounted: Set<String>)] = [
        "Popover-1": ([#"type-mismatch: field "/trigger" expects string | array but got object"#], ["Icon"]),
    ]

    /// The errors a program reports and the components it names that never mount.
    static func exceptions(_ name: String) -> (errors: [String], notMounted: Set<String>) {
        let beyond = beyondUpstream[name], refused = refusedByTheRuntime[name]
        return ((beyond?.errors ?? []) + (refused?.errors ?? []),
                (beyond?.notMounted ?? []).union(refused?.notMounted ?? []).union(notMountedUntilPressed[name] ?? []))
    }

    /// The example programs, by file name, in name order.
    func examples() throws -> [(name: String, source: String)] {
        let directory = try XCTUnwrap(Bundle.module.url(forResource: "Examples", withExtension: nil, subdirectory: "Fixtures"))
        let files = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "oui" }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }
        return try files.map { ($0.deletingPathExtension().lastPathComponent, try String(contentsOf: $0, encoding: .utf8)) }
    }

    /// The library's component names a program calls (`Name(`), outside its strings and comments.
    func componentsNamed(in source: String) -> Set<String> {
        let names = Set(IntelligentUI.library.componentNames)
        let code = source.split(separator: "\n", omittingEmptySubsequences: false)
            .filter { !$0.trimmingCharacters(in: .whitespaces).hasPrefix("//") }
            .joined(separator: "\n")
            .replacing(/"(?:[^"\\]|\\.)*"/, with: "\"\"")
        return Set(code.matches(of: /([A-Z][A-Za-z0-9]*)\(/).map { String($0.output.1) }).intersection(names)
    }

    func testTheExamplesAreTheGallerysAndTheNewInputs() throws {
        let names = try examples().map(\.name)
        XCTAssertEqual(names.count, 66)
        for input in ["Select", "SegmentedControl", "Slider", "Checkbox", "RadioGroup", "DatePicker"] {
            XCTAssertTrue(names.contains("\(input)-1"), input)
        }
        for (name, source) in try examples() {
            XCTAssertTrue(source.hasPrefix("// title: "), name)
        }
    }

    /// Each program parses without a diagnostic (apart from `exceptions`') or an unresolved
    /// reference, and has a root.
    func testEachExampleParses() throws {
        let parser = try OpenUILang.Library(json: LangText(IntelligentUI.library.specJSON))
        for (name, source) in try examples() {
            let result = parser.parse(LangText(source))
            XCTAssertEqual(result.meta.errors.map(\.description), Self.exceptions(name).errors, name)
            XCTAssertEqual(result.meta.unresolved, [], name)
            XCTAssertFalse(result.meta.incomplete, name)
            XCTAssertNotNil(result.root, name)
        }
    }

    /// Each program draws with no errors (apart from `exceptions`'), its root statement's
    /// component mounts as the root, and every component it names mounts (a part: its parent;
    /// apart from `exceptions`').
    func testEachExampleDraws() throws {
        let parser = try OpenUILang.Library(json: LangText(IntelligentUI.library.specJSON))
        for (name, source) in try examples() {
            let drawn = Drawn(source, height: 1600)
            XCTAssertEqual(drawn.session.errors.map(\.description), Self.exceptions(name).errors, name)
            let root = try XCTUnwrap(parser.parse(LangText(source)).root?.typeName, name)
            XCTAssertEqual(drawn.root?.typeName, root, name)
            let expected = Set(componentsNamed(in: source).map { Self.parts[$0] ?? $0 })
                .subtracting(Self.exceptions(name).notMounted)
            let missing = expected.subtracting(drawn.everMounted)
            XCTAssertEqual(missing, [], "\(name): named but not mounted; mounted \(drawn.everMounted.sorted())")
        }
    }

    /// The exceptions name files that exist.
    func testTheExceptionsNameExamples() throws {
        let names = Set(try examples().map(\.name))
        for name in Set(Self.notMountedUntilPressed.keys).union(Self.beyondUpstream.keys).union(Self.refusedByTheRuntime.keys) {
            XCTAssertTrue(names.contains(name), name)
        }
    }

    /// Every component is named by at least one example.
    func testTheExamplesNameEveryComponent() throws {
        let named = try examples().reduce(into: Set<String>()) { $0.formUnion(componentsNamed(in: $1.source)) }
        let all = IntelligentUI.library.componentNames
        XCTAssertEqual(all.count, 50)
        XCTAssertEqual(Set(all).subtracting(named).sorted(), [])
    }

    /// The prompt's example programs (after their `Example n: ...:` line) parse with no diagnostic
    /// and draw with no error, and no rule or example names a component this library leaves out.
    func testThePromptExamplesWorkWithThisLibrary() throws {
        let options = IntelligentUI.promptOptions
        XCTAssertEqual(options.examples.count, 3)
        XCTAssertEqual(options.bindings, true)
        let parser = try OpenUILang.Library(json: LangText(IntelligentUI.library.specJSON))
        for example in options.examples {
            let program = try XCTUnwrap(example.components(separatedBy: ":\n\n").dropFirst().first, example)
            let result = parser.parse(LangText(program))
            XCTAssertEqual(result.meta.errors.map(\.description), [], example)
            XCTAssertEqual(result.meta.unresolved, [], example)
            XCTAssertNotNil(result.root, example)
            XCTAssertEqual(Drawn(program, height: 1600).session.errors.map(\.description), [], example)
        }
        for text in options.additionalRules + options.examples {
            XCTAssertFalse(text.contains("HtmlView") || text.contains("YouTube"), text)
        }
    }
}
#endif

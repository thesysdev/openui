// The library's spec equals upstream's (Fixtures/expected-spec.json, written by Fixtures/reference.mjs
// from packages/libraries/intelligent-ui, less the YouTube and HtmlView components): the whole
// spec, then each component, $defs entry, group and function on its own so a failure names it.
// The places where the runtime makes the spec differ are listed in `UpstreamDifferences` and
// checked exactly, both sides; everything else must be equal.
import Foundation
import OpenUI
import XCTest
@testable import OpenUIIntelligentUI

/// Where this library's spec and prompt differ from upstream's because of the runtime (README,
/// Differences from upstream). The fixtures stay upstream's; the parity tests check that each
/// place holds exactly `upstream` there and exactly `swift` here, and that nothing else differs.
enum UpstreamDifferences {
    /// One place in the spec: the keys to it, and the JSON (sorted keys, as `SpecParityTests.text`
    /// writes it) upstream and this library have there.
    struct Place {
        let path: [String]
        let upstream: String
        let swift: String
    }

    /// One piece of a prompt line: upstream's text, which occurs once in its prompt, and this
    /// library's in its place.
    struct Line {
        let upstream: String
        let swift: String
    }

    // 1. Popover's example. A slot is the runtime's union `string | Node[]`, which refuses a lone
    //    component (upstream's `renderSlot` draws one), so the description shows a one-item list.
    static let popoverUpstream = #"Shows content in a small panel when the trigger is clicked: a definition, a source, details behind an Icon("info", "sm"). The trigger is text or an Icon, never a Button: it is a button already."#
    static let popoverSwift = #"Shows content in a small panel when the trigger is clicked: a definition, a source, details behind an [Icon("info", "sm")]. The trigger is text or an Icon, never a Button: it is a button already."#

    // 2. Chart's `data` and 3. @Pivot's result are upstream's `Record<string, string | number>[]`.
    //    The runtime's record is a Swift dictionary, which loses the keys' order (the order decides
    //    Chart's default category and series), and a prop type cannot be written by hand, so both
    //    are `any[]` and the rows are read as written.
    static let chartSignature = (
        upstream: #"Chart(type: "bar" | "line" | "area" | "pie" | "donut" | "scatter", data: Record<string, string | number>[], x?: string, series?: string[], format?: "number" | "percent", stacked?: boolean, height?: number)"#,
        swift: #"Chart(type: "bar" | "line" | "area" | "pie" | "donut" | "scatter", data: any[], x?: string, series?: string[], format?: "number" | "percent", stacked?: boolean, height?: number)"#)
    static let pivotSignature = (
        upstream: #"Pivot(rows: any[], rowKey: string, colKey: string, field?: string, agg?: "sum" | "avg" | "count" | "min" | "max") → Record<string, string | number>[]"#,
        swift: #"Pivot(rows: any[], rowKey: string, colKey: string, field?: string, agg?: "sum" | "avg" | "count" | "min" | "max") → any[]"#)
    static let recordRows = #"{"items":{"additionalProperties":{"anyOf":[{"type":"string"},{"type":"number"}]},"propertyNames":{"type":"string"},"type":"object"},"type":"array"}"#
    static let anyRows = #"{"items":{},"type":"array"}"#

    static func quoted(_ text: String) -> String {
        String(decoding: try! JSONSerialization.data(withJSONObject: text, options: [.fragmentsAllowed]), as: UTF8.self)
    }

    static let spec: [Place] = [
        Place(path: ["components", "Popover", "description"], upstream: quoted(popoverUpstream), swift: quoted(popoverSwift)),
        Place(path: ["schema", "$defs", "Popover", "description"], upstream: quoted(popoverUpstream), swift: quoted(popoverSwift)),
        Place(path: ["components", "Chart", "signature"], upstream: quoted(chartSignature.upstream), swift: quoted(chartSignature.swift)),
        Place(path: ["schema", "$defs", "Chart", "properties", "data"], upstream: recordRows, swift: anyRows),
        Place(path: ["functions", "Pivot", "signature"], upstream: quoted(pivotSignature.upstream), swift: quoted(pivotSignature.swift)),
        Place(path: ["schema", "functions", "Pivot", "returns"], upstream: recordRows, swift: anyRows),
    ]

    static let prompt: [Line] = [
        Line(upstream: "Popover(trigger: string | Node[], content: string | Node[]) — " + popoverUpstream,
             swift: "Popover(trigger: string | Node[], content: string | Node[]) — " + popoverSwift),
        Line(upstream: chartSignature.upstream + " — ", swift: chartSignature.swift + " — "),
        Line(upstream: "@" + pivotSignature.upstream + " — ", swift: "@" + pivotSignature.swift + " — "),
    ]
}

final class SpecParityTests: XCTestCase {
    func json(_ data: Data) throws -> [String: Any] {
        try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    /// Compact JSON with sorted keys, so a failure shows the difference.
    func text(_ value: Any?) -> String {
        guard let value, let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys, .fragmentsAllowed])
        else { return "nil" }
        return String(decoding: data, as: UTF8.self)
    }

    /// Upstream's spec as the fixture has it.
    func upstreamSpec() throws -> [String: Any] {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "Fixtures/expected-spec", withExtension: "json"))
        return try json(Data(contentsOf: url))
    }

    /// The spec this library must equal: upstream's with `UpstreamDifferences.spec` applied. Each
    /// place must hold exactly upstream's recorded value first, so a fixture that moves on fails here.
    func expected() throws -> [String: Any] {
        var spec: Any = try upstreamSpec()
        for place in UpstreamDifferences.spec {
            XCTAssertEqual(text(value(spec, at: place.path)), place.upstream, "upstream's \(place.path.joined(separator: "."))")
            let swift = try JSONSerialization.jsonObject(with: Data(place.swift.utf8), options: [.fragmentsAllowed])
            spec = try replacing(spec, at: place.path[...], with: swift)
        }
        return try XCTUnwrap(spec as? [String: Any])
    }

    func value(_ root: Any?, at path: [String]) -> Any? {
        path.reduce(root) { ($0 as? [String: Any])?[$1] }
    }

    func replacing(_ root: Any, at path: ArraySlice<String>, with value: Any) throws -> Any {
        guard let key = path.first else { return value }
        var object = try XCTUnwrap(root as? [String: Any], key)
        object[key] = try replacing(try XCTUnwrap(object[key], key), at: path.dropFirst(), with: value)
        return object
    }

    /// Each documented difference is real, on both sides: upstream's fixture holds `upstream` at the
    /// place and this library's spec holds `swift`.
    func testTheDocumentedDifferencesAreExact() throws {
        let spec = try json(Data(IntelligentUI.library.specJSON.utf8))
        let upstream = try upstreamSpec()
        XCTAssertEqual(UpstreamDifferences.spec.count, 6)
        for place in UpstreamDifferences.spec {
            let name = place.path.joined(separator: ".")
            XCTAssertEqual(text(value(upstream, at: place.path)), place.upstream, "upstream's \(name)")
            XCTAssertEqual(text(value(spec, at: place.path)), place.swift, name)
            XCTAssertNotEqual(place.upstream, place.swift, name)
        }
    }

    func testEachComponentEqualsUpstream() throws {
        let spec = try json(Data(IntelligentUI.library.specJSON.utf8))
        let expected = try expected()
        let components = try XCTUnwrap(spec["components"] as? [String: Any])
        let upstream = try XCTUnwrap(expected["components"] as? [String: Any])
        for (name, entry) in components {
            XCTAssertEqual(text(entry), text(upstream[name]), name)
        }
        let defs = try XCTUnwrap((spec["schema"] as? [String: Any])?["$defs"] as? [String: Any])
        let upstreamDefs = try XCTUnwrap((expected["schema"] as? [String: Any])?["$defs"] as? [String: Any])
        // The Swift spec writes each definition's `id` (as react-lang does with zod 4's ids); the
        // reference's zod omits it. The prompt never reads it.
        for (name, def) in defs {
            var def = try XCTUnwrap(def as? [String: Any])
            def.removeValue(forKey: "id")
            XCTAssertEqual(text(def), text(upstreamDefs[name]), name)
        }
    }

    /// Every group: name, components in order and notes, in upstream's order.
    func testAllGroupsEqualUpstream() throws {
        let spec = try json(Data(IntelligentUI.library.specJSON.utf8))
        let groups = try XCTUnwrap(spec["componentGroups"] as? [[String: Any]])
        let upstream = try XCTUnwrap(expected()["componentGroups"] as? [[String: Any]])
        XCTAssertEqual(groups.compactMap { $0["name"] as? String },
                       ["Layout", "Text", "Inputs", "Media and data", "Play", "Drawing"])
        XCTAssertEqual(groups.count, upstream.count)
        for (mine, theirs) in zip(groups, upstream) {
            XCTAssertEqual(text(mine), text(theirs), theirs["name"] as? String ?? "?")
        }
    }

    /// The whole spec equals upstream's: the same top-level members, root, the 50 components in
    /// upstream's order, the groups, the functions and the schema (properties, required, $defs and
    /// functions). The documented differences are taken out first: each `$defs` entry's `id` (the
    /// Swift spec writes it, the reference's zod does not; the prompt never reads it) and the
    /// places in `UpstreamDifferences.spec` (`expected()` applies them).
    func testWholeSpecEqualsUpstream() throws {
        let specText = IntelligentUI.library.specJSON
        var spec = try json(Data(specText.utf8))
        let upstream = try expected()
        XCTAssertEqual(Set(spec.keys), Set(upstream.keys))
        XCTAssertEqual(spec["root"] as? String, "Col")
        XCTAssertEqual(text(spec["root"]), text(upstream["root"]))

        let order = try keyOrder(specText, "components")
        XCTAssertEqual(order.count, 50)
        XCTAssertEqual(order, try keyOrder(fixtureText(), "components"))
        XCTAssertEqual(try keyOrder(specText, "functions"), try keyOrder(fixtureText(), "functions"))

        var schema = try XCTUnwrap(spec["schema"] as? [String: Any])
        var defs = try XCTUnwrap(schema["$defs"] as? [String: Any])
        for (name, def) in defs {
            var def = try XCTUnwrap(def as? [String: Any])
            def.removeValue(forKey: "id")
            defs[name] = def
        }
        schema["$defs"] = defs
        spec["schema"] = schema
        for key in upstream.keys.sorted() {
            XCTAssertEqual(text(spec[key]), text(upstream[key]), key)
        }
        XCTAssertEqual(text(spec), text(upstream))
    }

    /// The 59 functions: each one's prompt entry (`functions`: signature and description) and
    /// schema (`schema.functions`: description, params and returns), in upstream's order.
    func testEachFunctionEqualsUpstream() throws {
        let specText = IntelligentUI.library.specJSON
        let spec = try json(Data(specText.utf8))
        let expected = try expected()
        let functions = try XCTUnwrap(spec["functions"] as? [String: Any])
        let upstream = try XCTUnwrap(expected["functions"] as? [String: Any])
        XCTAssertEqual(functions.count, 59)
        XCTAssertEqual(Set(functions.keys), Set(upstream.keys))
        for (name, entry) in upstream {
            XCTAssertEqual(text(functions[name]), text(entry), name)
        }
        let schema = try XCTUnwrap((spec["schema"] as? [String: Any])?["functions"] as? [String: Any])
        let upstreamSchema = try XCTUnwrap((expected["schema"] as? [String: Any])?["functions"] as? [String: Any])
        XCTAssertEqual(Set(schema.keys), Set(upstreamSchema.keys))
        for (name, entry) in upstreamSchema {
            XCTAssertEqual(text(schema[name]), text(entry), name)
        }
        // `number | null` results (`z.number().nullable()`), which the runtime writes for a
        // `Double?` result.
        for name in ["Sqrt", "Change"] {
            XCTAssertEqual(text((schema[name] as? [String: Any])?["returns"]), #"{"anyOf":[{"type":"number"},{"type":"null"}]}"#, name)
        }
        // The order the prompt lists them in.
        XCTAssertEqual(try keyOrder(specText, "functions"), try keyOrder(fixtureText(), "functions"))
    }

    func fixtureText() throws -> String {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "Fixtures/expected-spec", withExtension: "json"))
        return try String(contentsOf: url, encoding: .utf8)
    }

    /// The keys of a top-level object member in document order (JSONSerialization drops order).
    func keyOrder(_ json: String, _ member: String) throws -> [String] {
        guard case .object(let root) = try OpenUIValue(json: json).kind, case .object(let object)? = root[member]?.kind
        else { return [] }
        return object.keys
    }
}

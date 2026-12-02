// The library's spec equals upstream's (Fixtures/expected-spec.json, written by Fixtures/reference.mjs
// from packages/libraries/intelligent-ui, less the YouTube and HtmlView components): the whole
// spec, then each component, $defs entry, group and function on its own so a failure names it.
import Foundation
import OpenUI
import XCTest
@testable import OpenUIIntelligentUI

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

    func expected() throws -> [String: Any] {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "Fixtures/expected-spec", withExtension: "json"))
        return try json(Data(contentsOf: url))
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
    /// functions). Two documented differences are taken out first: each `$defs` entry's `id` (the
    /// Swift spec writes it, the reference's zod does not; the prompt never reads it) and the
    /// `returns` schema of the two `number | null` functions (`nullableResults`, a runtime gap).
    func testWholeSpecEqualsUpstream() throws {
        let specText = IntelligentUI.library.specJSON
        var spec = try json(Data(specText.utf8))
        var upstream = try expected()
        XCTAssertEqual(Set(spec.keys), Set(upstream.keys))
        XCTAssertEqual(spec["root"] as? String, "Col")
        XCTAssertEqual(text(spec["root"]), text(upstream["root"]))

        let order = try keyOrder(specText, "components")
        XCTAssertEqual(order.count, 50)
        XCTAssertEqual(order, try keyOrder(fixtureText(), "components"))
        XCTAssertEqual(try keyOrder(specText, "functions"), try keyOrder(fixtureText(), "functions"))

        // The two documented differences, then everything else as JSON values.
        var schema = try XCTUnwrap(spec["schema"] as? [String: Any])
        var defs = try XCTUnwrap(schema["$defs"] as? [String: Any])
        for (name, def) in defs {
            var def = try XCTUnwrap(def as? [String: Any])
            def.removeValue(forKey: "id")
            defs[name] = def
        }
        schema["$defs"] = defs
        var upstreamSchema = try XCTUnwrap(upstream["schema"] as? [String: Any])
        schema["functions"] = try withoutNullableReturns(schema["functions"])
        upstreamSchema["functions"] = try withoutNullableReturns(upstreamSchema["functions"])
        spec["schema"] = schema
        upstream["schema"] = upstreamSchema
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
            guard let nullable = Self.nullableResults[name] else {
                XCTAssertEqual(text(schema[name]), text(entry), name)
                continue
            }
            // Runtime gap: a `Double?` result writes `returns` without upstream's `| null`.
            var mine = try XCTUnwrap(schema[name] as? [String: Any])
            var theirs = try XCTUnwrap(entry as? [String: Any])
            XCTAssertEqual(text(mine.removeValue(forKey: "returns")), nullable.swift, name)
            XCTAssertEqual(text(theirs.removeValue(forKey: "returns")), nullable.upstream, name)
            XCTAssertEqual(text(mine), text(theirs), name)
        }
        // The order the prompt lists them in.
        XCTAssertEqual(try keyOrder(specText, "functions"), try keyOrder(fixtureText(), "functions"))
    }

    /// The functions whose result is `number | null` upstream (`z.number().nullable()`). The runtime
    /// writes an optional result's schema as the wrapped type's, so `schema.functions.<name>.returns`
    /// is `{"type":"number"}` here; the prompt signature (`→ number`) is the same as upstream's.
    static let nullableResults = [
        "Sqrt": (swift: #"{"type":"number"}"#, upstream: #"{"anyOf":[{"type":"number"},{"type":"null"}]}"#),
        "Change": (swift: #"{"type":"number"}"#, upstream: #"{"anyOf":[{"type":"number"},{"type":"null"}]}"#),
    ]

    /// `schema.functions` without the `returns` of the `nullableResults` functions
    /// (testEachFunctionEqualsUpstream checks those).
    func withoutNullableReturns(_ functions: Any?) throws -> [String: Any] {
        var functions = try XCTUnwrap(functions as? [String: Any])
        for name in Self.nullableResults.keys {
            var entry = try XCTUnwrap(functions[name] as? [String: Any], name)
            entry.removeValue(forKey: "returns")
            functions[name] = entry
        }
        return functions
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

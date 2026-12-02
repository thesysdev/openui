// The library's spec equals upstream's (Fixtures/expected-spec.json, written by Fixtures/reference.mjs
// from packages/libraries/intelligent-ui): each component the Swift library has, its schema entry,
// and the named types.
import Foundation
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
}

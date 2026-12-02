// The repository's root Package.swift (the one an install by URL reads) exposes the same products
// as this package, and its targets have the same names as theirs.
#if os(macOS)
import Foundation
import XCTest

final class RootManifestTests: XCTestCase {
    /// packages/swift-lang, from this file (Tests/OpenUITests).
    let package = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    func manifest(_ path: String) throws -> String {
        try String(contentsOf: package.appendingPathComponent(path).appendingPathComponent("Package.swift"), encoding: .utf8)
    }

    /// The names in `.library(name: "X"` / `.plugin(name: "X"` (products) or `.target(name: "X"` /
    /// `.macro(name: "X"` / `.plugin(name: "X"` (targets; a plugin is both).
    func names(_ text: String, _ kinds: [String]) -> Set<String> {
        var out = Set<String>()
        for kind in kinds {
            let regex = try! NSRegularExpression(pattern: "\\.\(kind)\\(\\s*name: \"([A-Za-z]+)\"")
            for m in regex.matches(in: text, range: NSRange(text.startIndex..., in: text)) {
                out.insert(String(text[Range(m.range(at: 1), in: text)!]))
            }
        }
        return out
    }

    func testRootExposesTheProductsOfThisPackage() throws {
        let root = try manifest("../.."), lang = try manifest(".")
        XCTAssertEqual(names(root, ["library", "plugin"]), names(lang, ["library", "plugin"]))
        XCTAssertEqual(names(root, ["target", "macro", "plugin"]), names(lang, ["target", "macro", "plugin"]))
    }
}
#endif

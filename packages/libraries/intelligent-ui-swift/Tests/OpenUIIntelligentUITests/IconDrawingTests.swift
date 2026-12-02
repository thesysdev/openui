// Icon drawn from OpenUI Lang programs, and the bundled Lucide catalog it
// draws from. Ported from openui-rs's IconDrawingTests: the sizes, colours,
// upstream's name matching and every pinned icon's artwork.
#if os(macOS)
import CryptoKit
import OpenUI
import SwiftUI
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class IconDrawingTests: XCTestCase {
    private func sha256(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    func testIconDrawsAtAllFourSizesAndDefaultsToMedium() throws {
        let drawn = Drawn(#"""
        root = Row([Icon("minus", "sm"), Icon("minus", "md"), Icon("minus", "lg"), Icon("minus", "xl"), Icon("minus")], 0)
        """#, width: 200, height: 60)
        XCTAssertEqual(drawn.mounted["Icon"], 5)
        let frames = try (0..<5).map { try drawn.frame($0) }
        XCTAssertEqual(frames.map(\.size), [14, 18, 24, 32, 18].map { CGSize(width: $0, height: $0) })
        for frame in frames {
            // The minus runs across the middle in the ink; a quarter down is clear.
            let stroke = try drawn.pixel(frame.midX, frame.midY)
            XCTAssertLessThan(stroke.r, 120, "\(frame): \(stroke)")
            let clear = try drawn.pixel(frame.midX, frame.minY + frame.height / 4)
            XCTAssertEqual(clear, Pixel(r: 255, g: 255, b: 255, a: 255), "\(frame)")
        }
    }

    func testIconUsesItsColorOrTheInheritedForeground() throws {
        for scheme in [ColorScheme.light, .dark] {
            let drawn = Drawn(#"""
            root = Col([Row([Icon("minus", "xl", "info"), Icon("minus", "xl", "#ff0000"), Icon("minus", "xl", "var(--unused)"), Icon("minus", "xl", "transparent")], 0), Box([Icon("minus", "xl", "currentColor")], null, 0, 0, "#000000")], 0, "start")
            """#, width: 200, height: 100, colorScheme: scheme)
            let theme = scheme == .dark ? IntelligentTheme.dark : .light
            let background = scheme == .dark ? SwiftUI.Color.black : .white
            let frames = try (0..<4).map { try drawn.frame(0, $0) } + [try drawn.frame(1, 0)]
            let expected: [ThemeColor] = [theme.info, .hex(0xff0000), theme.ink]
            for (frame, color) in zip(frames, expected) {
                XCTAssert(try drawn.pixel(frame.midX, frame.midY).isClose(to: swatch(color, over: background), within: 12),
                          "\(scheme) \(frame)")
            }
            let page = scheme == .dark ? Pixel(r: 0, g: 0, b: 0, a: 255) : Pixel(r: 255, g: 255, b: 255, a: 255)
            XCTAssertEqual(try drawn.pixel(frames[3].midX, frames[3].midY), page, "transparent paints nothing")
            // A Box's background sets readable ink for its content: white on black.
            let onBlack = try drawn.pixel(frames[4].midX, frames[4].midY)
            XCTAssertGreaterThan(onBlack.r, 200, "\(scheme) \(onBlack)")
        }
    }

    func testNeighboringIconsKeepTheirSidesInACrowdedRow() throws {
        let drawn = Drawn(#"root = Row([Icon("minus", "xl"), Icon("plus", "sm")], 0)"#, width: 42, height: 40)
        let frames = try (0..<2).map { try drawn.frame($0) }
        XCTAssertEqual(frames.map(\.size), [CGSize(width: 32, height: 32), CGSize(width: 14, height: 14)])
        XCTAssertEqual(frames[0].maxX, frames[1].minX)
        XCTAssertEqual(frames[0].midY, frames[1].midY)
    }

    func testBlankNamesKeepTheirSlotEmpty() throws {
        let drawn = Drawn(#"root = Row([Icon("", "lg"), Icon("   ", "lg"), Icon("nonsense-glyph", "lg")], 0)"#,
                          width: 100, height: 40)
        let frames = try (0..<3).map { try drawn.frame($0) }
        XCTAssertEqual(frames.map(\.size), Array(repeating: CGSize(width: 24, height: 24), count: 3))
        let rep = try drawn.bitmap()
        let scale = CGFloat(rep.pixelsWide) / drawn.window.frame.width
        func painted(_ frame: CGRect) -> Bool {
            (Int(frame.minY * scale)..<Int(frame.maxY * scale)).contains { y in
                (Int(frame.minX * scale)..<Int(frame.maxX * scale)).contains { x in
                    (rep.colorAt(x: x, y: y)?.redComponent ?? 1) < 0.9
                }
            }
        }
        XCTAssertFalse(painted(frames[0]))
        XCTAssertFalse(painted(frames[1]))
        XCTAssert(painted(frames[2]), "an unknown name draws upstream's circle-dot fallback")
    }

    func testIconMatchesUpstreamSpellings() {
        let longSuffix = String(repeating: "A", count: 32_768)
        let cases: [(input: String, key: String)] = [
            ("map-pin", "map-pin"), ("MapPin", "map-pin"), ("mapPin", "map-pin"),
            ("  map_pin  ", "map-pin"), ("map pin", "map-pin"),
            ("ArrowUp10", "arrow-up-1-0"), ("Axis3d", "axis-3d"), ("Grid2x2", "grid-2x2"),
            ("home", "house"), ("file-x-2", "file-x-corner"),
            ("arrow-down-up", "arrow-down-up"), ("ArrowUpDown", "arrow-up-down"),
            ("move-right-up", "move-up-right"), ("MoveRightUp", "move-up-right"),
            ("MapPinDetailedMore", "map-pin"), ("pin-map-extra", "map-pin"),
            ("map-pin-\u{0301}", "map-pin"),
            ("map-pin-\(longSuffix)", "map-pin"),
            ("unknown-glyph-name", "circle-dot"),
        ]
        for (input, key) in cases {
            let expected = LucideGlyph.canonicalName(key)
            XCTAssertNotNil(expected, key)
            XCTAssertEqual(LucideGlyph.canonicalName(input), expected, String(input.prefix(80)))
        }
        XCTAssertNil(LucideGlyph.canonicalName(""))
        XCTAssertNil(LucideGlyph.canonicalName("   "))
        XCTAssertNotEqual(LucideGlyph.canonicalName("arrow-up-down"), LucideGlyph.canonicalName("arrow-down-up"))
    }

    func testEveryPinnedIconNameReadsItsArtwork() throws {
        let names = LucideGlyph.wireNames.sorted()
        // Digest of the sorted wire names in lucide-react 0.562.0's dynamicIconImports.
        XCTAssertEqual(names.count, 1912)
        XCTAssertEqual(sha256(Data(names.joined(separator: "\n").utf8)),
                       "d89903f97f65a5b0c11177e462690ac5d6ab86dfd08db2d778ee35e8cfe6c535")
        for name in names {
            XCTAssertFalse(LucideGlyph.shapes(named: name)?.isEmpty ?? true, name)
        }
    }

    func testTheLucideLicenseShipsWithTheCatalog() throws {
        // The release notice: the ISC grant and the notice for Feather portions.
        let url = try XCTUnwrap(LucideGlyph.resource("LICENSE", extension: "txt"))
        XCTAssertEqual(sha256(try Data(contentsOf: url)),
                       "3c57143f22dac950efebf84002e360bba5458c7b90fe583b0667aaaef1a7256e")
    }
}
#endif

// The Lucide artwork upstream's components/Icon draws (lucide-react 0.562.0,
// its DynamicIcon): the bundled catalog (Lucide/catalog.json, licence in
// Lucide/LICENSE.txt), upstream's name matching, and a view that strokes it.
import SwiftUI

enum LucideGlyph {
    private struct Catalog: Decodable {
        /// Canonical icon name to its SVG children.
        let artwork: [String: String]
        /// Wire name (and alias) to canonical name.
        let names: [String: String]
        /// The sorted words of a wire name to the canonical name that wins it.
        let permutations: [String: String]

        func match(_ name: String, longest: Int) -> String? {
            guard name.utf8.prefix(longest + 1).count <= longest else { return nil }
            return names[name] ?? permutations[name.components(separatedBy: "-").sorted().joined(separator: "-")]
        }

        /// Upstream's lookup: the exact name, then its kebab-case spellings,
        /// then the longest matching prefix, else `circle-dot`. nil for a blank name.
        func resolve(_ name: String, longest: Int) -> String? {
            if let exact = match(name, longest: longest) { return exact }
            let trimmed = JSWhitespace.trim(name)
            guard !trimmed.isEmpty else { return nil }
            func replace(_ text: String, _ regex: String, _ replacement: String) -> String {
                text.replacingOccurrences(of: regex, with: replacement, options: .regularExpression)
            }
            var base = ""
            var separator = false
            for scalar in trimmed.unicodeScalars {
                if scalar == "_" || JSWhitespace.isWhitespace(scalar) {
                    if !separator { base.append("-") }
                    separator = true
                } else {
                    base.unicodeScalars.append(scalar)
                    separator = false
                }
            }
            // A match spans the whole uppercase run. Skip interior starts
            // so a long run without a lowercase tail takes one scan.
            base = replace(base, "(?<![A-Z])([A-Z]+)([A-Z][a-z])", "$1-$2")
            base = replace(base, "([a-z0-9])([A-Z])", "$1-$2")
            base = replace(base, "([A-Za-z])([0-9])", "$1-$2").lowercased()
            for candidate in [base, replace(base, "([0-9])(?=[0-9])", "$1-"),
                              replace(base, "([0-9])x-([0-9])", "$1x$2"),
                              replace(base, "([0-9])x-([0-9])", "$1-x-$2")] {
                if let icon = match(candidate, longest: longest) { return icon }
            }
            // Only prefixes as long as a catalog key can match. Keep the
            // following separator so the longest possible prefix is tried.
            // JavaScript splits on the hyphen even next to a combining mark.
            var prefix = base.unicodeScalars.prefix(longest + 1)
            while let separator = prefix.lastIndex(of: "-") {
                prefix = prefix.prefix(upTo: separator)
                if let icon = match(String(prefix), longest: longest) { return icon }
            }
            return names["circle-dot"]
        }
    }

    /// A file of the bundled Lucide folder.
    static func resource(_ name: String, extension ext: String) -> URL? {
        Bundle.module.url(forResource: name, withExtension: ext, subdirectory: "Lucide")
    }

    private static let catalog: Catalog? = {
        guard let url = resource("catalog", extension: "json"),
              let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Catalog.self, from: data)
    }()
    private static let longestName = catalog?.names.keys.map { $0.utf8.count }.max() ?? 0

    fileprivate final class Artwork: Sendable {
        let shapes: [LucideShape]
        init(_ shapes: [LucideShape]) { self.shapes = shapes }
    }

    @MainActor private static let artworks = NSCache<NSString, Artwork>()
    /// Artwork by the name as written (NSString compares code units, so only the same bytes hit).
    @MainActor private static let artworksByName = NSCache<NSString, Artwork>()

    /// Every wire name in the catalog (for tests).
    static var wireNames: [String] { catalog.map { Array($0.names.keys) } ?? [] }

    /// The canonical icon a name draws: nil for a blank name.
    static func canonicalName(_ name: String) -> String? { catalog?.resolve(name, longest: longestName) }

    @MainActor static func shapes(named name: String) -> [LucideShape]? { artwork(named: name)?.shapes }

    /// The parsed artwork a name draws, shared by every icon that draws it (so views compare it by identity).
    @MainActor fileprivate static func artwork(named name: String) -> Artwork? {
        // A name drawn before skips the lookup (an unknown one runs several regular expressions).
        if let cached = artworksByName.object(forKey: name as NSString) { return cached }
        guard let catalog, let key = catalog.resolve(name, longest: longestName) else { return nil }
        if let cached = artworks.object(forKey: key as NSString) {
            artworksByName.setObject(cached, forKey: name as NSString)
            return cached
        }
        guard let markup = catalog.artwork[key], let shapes = LucideShape.read(markup) else { return nil }
        let artwork = Artwork(shapes)
        artworks.setObject(artwork, forKey: key as NSString)
        artworksByName.setObject(artwork, forKey: name as NSString)
        return artwork
    }
}

/// A Lucide icon stroked in a square, at upstream's 1.8 stroke in 24-unit
/// artwork coordinates. nil for a blank name.
@_spi(OpenUIIntelligentUIParts) public struct LucideDrawing: View {
    private let artwork: LucideGlyph.Artwork
    private let tint: Color
    private let lineWidth: CGFloat

    @MainActor public init?(name: String?, tint: Color, lineWidth: CGFloat = 1.8) {
        guard let name, let artwork = LucideGlyph.artwork(named: name) else { return nil }
        self.artwork = artwork
        self.tint = tint
        self.lineWidth = lineWidth
    }

    public var body: some View {
        LucideCanvas(artwork: artwork, tint: tint, lineWidth: lineWidth)
            .equatable()
            .accessibilityHidden(true)
            .allowsHitTesting(false)
    }
}

/// The strokes, redrawn only when the artwork, tint or width changes (a Canvas closure cannot
/// be compared, so without this every update of the icon's parent redraws it).
private struct LucideCanvas: View, Equatable {
    let artwork: LucideGlyph.Artwork
    let tint: Color
    let lineWidth: CGFloat

    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.artwork === rhs.artwork && lhs.tint == rhs.tint && lhs.lineWidth == rhs.lineWidth
    }

    var body: some View {
        let shapes = artwork.shapes
        Canvas { context, size in
            let scale = min(size.width, size.height) / 24
            context.translateBy(x: (size.width - 24 * scale) / 2, y: (size.height - 24 * scale) / 2)
            context.scaleBy(x: scale, y: scale)
            let stroke = StrokeStyle(lineWidth: lineWidth, lineCap: .round, lineJoin: .round)
            for shape in shapes {
                if shape.filled { context.fill(shape.path, with: .color(tint)) }
                context.stroke(shape.path, with: .color(tint), style: stroke)
            }
        }
    }
}

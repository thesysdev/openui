// A table cell's words, made once: the SwiftUI text that draws them and the
// width Core Text measures for them. Tables size their tracks from these
// widths instead of measuring views, so a cell is styled and measured once,
// when its row first arrives, not on every layout.
import CoreText
import Foundation
import SwiftUI

struct TableText {
    /// The words as StyledWords draws them (whitespace collapsed, inline marks as fonts).
    let text: SwiftUI.Text
    /// The width of one line of the words, rounded up to a whole point.
    let width: CGFloat
    let isEmpty: Bool
    /// The words with their Core Text fonts, for measuring wrapped lines.
    let measurable: NSAttributedString

    /// The lines the words take at `width`, as Core Text breaks them.
    func lines(at width: CGFloat) -> Int {
        guard measurable.length > 0 else { return 0 }
        if self.width <= width { return 1 }
        let typesetter = CTTypesetterCreateWithAttributedString(measurable)
        var start = 0, lines = 0
        while start < measurable.length {
            start += max(1, CTTypesetterSuggestLineBreak(typesetter, start, Double(max(1, width))))
            lines += 1
        }
        return lines
    }

    /// Cell text through upstream's `inline()` Markdown.
    @MainActor static func markdown(_ source: String, style: WordStyle, theme: IntelligentTheme) -> Self {
        // Most cells are plain words: only these characters start an inline mark.
        let plain = !source.unicodeScalars.contains { "*_~`[".unicodeScalars.contains($0) }
        if plain { return Self.plain(source, style: style) ?? make(AttributedString(source), style: style, theme: theme) }
        return make(markdownWords(source, size: style.metrics.size), style: style, theme: theme)
    }

    /// Words with no Markdown (a Table header).
    @MainActor static func plain(_ source: String, style: WordStyle, theme: IntelligentTheme) -> Self {
        plain(source, style: style) ?? make(AttributedString(source), style: style, theme: theme)
    }

    /// Words with no marks and no whitespace to collapse, in the base font; nil for other words.
    @MainActor private static func plain(_ source: String, style: WordStyle) -> Self? {
        guard !style.strike else { return nil }
        var previousSpace = true
        for scalar in source.unicodeScalars {
            let space = scalar == " "
            if space && previousSpace { return nil }
            if !space && JSWhitespace.isWhitespace(scalar) { return nil }
            previousSpace = space
        }
        if previousSpace && !source.isEmpty { return nil }
        let key = style.fontKey(for: [])
        let font = FontCache.shared.font(key)
        return Self(text: SwiftUI.Text(verbatim: source).font(Font(font)).tracking(style.metrics.tracking),
                    width: WidthCache.shared.width(source, font: key, tracking: style.metrics.tracking),
                    isEmpty: source.isEmpty,
                    measurable: NSAttributedString(string: source, attributes: [.init(kCTFontAttributeName as String): font]))
    }

    /// StyledWords' `rendered(theme:)`, plus a Core Text measurement of the same runs.
    @MainActor static func make(_ words: AttributedString, style: WordStyle, theme: IntelligentTheme) -> Self {
        let visible = InlineText.whitespace(words, preserveLines: false)
        var styled = visible
        let measured = NSMutableAttributedString()
        for run in visible.runs {
            let intent = run.inlinePresentationIntent ?? []
            let code = intent.contains(.code)
            if code { styled[run.range].backgroundColor = theme.surface.color }
            styled[run.range].inlinePresentationIntent = nil
            let font = style.ctFont(for: intent)
            styled[run.range].font = run.font ?? Font(font)
            if style.strike || intent.contains(.strikethrough) { styled[run.range].strikethroughStyle = .single }
            if run.link != nil { styled[run.range].underlineStyle = .init(pattern: .solid, color: theme.borderStrong.color) }
            // markdownWords sets code's font: monospaced at 0.88em, semibold inside strong text.
            let measuredFont = code
                ? textPlatformFont(size: style.metrics.size * 0.88,
                                   weight: intent.contains(.stronglyEmphasized) ? 600 : 400, mono: true)
                : font
            measured.append(NSAttributedString(string: String(visible[run.range].characters),
                                               attributes: [.init(kCTFontAttributeName as String): measuredFont]))
        }
        let width = measure(measured, tracking: style.metrics.tracking)
        return Self(text: SwiftUI.Text(styled).tracking(style.metrics.tracking), width: width,
                    isEmpty: visible.characters.isEmpty, measurable: measured)
    }
}

/// One line's width.
private func measure(_ string: NSAttributedString, tracking: CGFloat) -> CGFloat {
    guard string.length > 0 else { return 0 }
    let line = CTLineCreateWithAttributedString(string)
    return (CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil)) + tracking * CGFloat(string.length)).rounded(.up)
}

/// Widths of plain words already measured: a table repeats its values (a status, a unit, a name).
@MainActor
private final class WidthCache {
    static let shared = WidthCache()
    private struct Key: Hashable {
        let text: String
        let font: FontCache.Key
        let tracking: CGFloat
    }
    private var widths: [Key: CGFloat] = [:]

    /// Keyed by the font's parameters: FontCache may let a font go and make it again.
    func width(_ text: String, font: FontCache.Key, tracking: CGFloat) -> CGFloat {
        let key = Key(text: text, font: font, tracking: tracking)
        if let width = widths[key] { return width }
        let attributes: [NSAttributedString.Key: Any] = [.init(kCTFontAttributeName as String): FontCache.shared.font(font)]
        let width = measure(NSAttributedString(string: text, attributes: attributes), tracking: tracking)
        if widths.count >= 4096 { widths.removeAll(keepingCapacity: true) }
        widths[key] = width
        return width
    }
}

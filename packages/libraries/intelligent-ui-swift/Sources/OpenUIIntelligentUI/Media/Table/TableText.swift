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
    static func markdown(_ source: String, style: WordStyle, theme: IntelligentTheme) -> Self {
        // Most cells are plain words: only these characters start an inline mark.
        let plain = !source.unicodeScalars.contains { "*_~`[".unicodeScalars.contains($0) }
        if plain { return Self.plain(source, style: style) ?? make(AttributedString(source), style: style, theme: theme) }
        return make(markdownWords(source, size: style.metrics.size), style: style, theme: theme)
    }

    /// Words with no Markdown (a Table header).
    static func plain(_ source: String, style: WordStyle, theme: IntelligentTheme) -> Self {
        plain(source, style: style) ?? make(AttributedString(source), style: style, theme: theme)
    }

    /// Words with no marks and no whitespace to collapse, in the base font; nil for other words.
    private static func plain(_ source: String, style: WordStyle) -> Self? {
        guard !style.strike else { return nil }
        var previousSpace = true
        for scalar in source.unicodeScalars {
            let space = scalar == " "
            if space && previousSpace { return nil }
            if !space && JSWhitespace.isWhitespace(scalar) { return nil }
            previousSpace = space
        }
        if previousSpace && !source.isEmpty { return nil }
        let font = style.ctFont(for: [])
        return Self(text: SwiftUI.Text(verbatim: source).font(Font(font)).tracking(style.metrics.tracking),
                    width: WidthCache.shared.width(source, font: font, tracking: style.metrics.tracking),
                    isEmpty: source.isEmpty,
                    measurable: NSAttributedString(string: source, attributes: [.init(kCTFontAttributeName as String): font]))
    }

    /// StyledWords' `rendered(theme:)`, plus a Core Text measurement of the same runs.
    static func make(_ words: AttributedString, style: WordStyle, theme: IntelligentTheme) -> Self {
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
private final class WidthCache: @unchecked Sendable {
    static let shared = WidthCache()
    private struct Key: Hashable {
        let text: String
        let font: ObjectIdentifier
        let tracking: CGFloat
    }
    private let lock = NSLock()
    private var widths: [Key: CGFloat] = [:]

    func width(_ text: String, font: CTFont, tracking: CGFloat) -> CGFloat {
        // Fonts come from FontCache and live as long as the process, so their identity is stable.
        let key = Key(text: text, font: ObjectIdentifier(font), tracking: tracking)
        lock.lock()
        if let width = widths[key] { lock.unlock(); return width }
        lock.unlock()
        let width = measure(NSAttributedString(string: text, attributes: [.init(kCTFontAttributeName as String): font]),
                            tracking: tracking)
        lock.lock()
        if widths.count >= 4096 { widths.removeAll(keepingCapacity: true) }
        widths[key] = width
        lock.unlock()
        return width
    }
}

// The type the text components draw with: upstream's font sizes, CSS line
// heights, weights (the system font is variable, so any CSS weight) and the
// inline marks (strong, emphasis, code, strike, links) of shared/text.ts.
// Fonts are Core Text fonts, so SwiftUI draws and Core Text measures the
// same glyphs (InlineParagraph lays out mixed text with them).
import CoreText
import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// A size, a CSS line height in points (nil inherits it), a CSS weight and tracking.
struct TextMetrics: Equatable, Sendable {
    var size: CGFloat
    var height: CGFloat?
    var weight: CGFloat = 400
    var tracking: CGFloat = 0

    /// `factor` is the CSS unitless line height.
    init(_ size: CGFloat, _ factor: CGFloat? = nil, weight: CGFloat = 400, tracking: CGFloat = 0) {
        self.size = size
        height = factor.map { size * $0 }
        self.weight = weight
        self.tracking = tracking
    }

    /// components/Title: the size steps (lg, 2xl and 3xl are smaller on a
    /// compact viewport), all at weight 640.
    static func title(_ size: OIUTitleSize?, compact: Bool) -> Self {
        switch size {
        case .sm: Self(15, 1.5, weight: 640)
        case .lg: Self(compact ? 19 : 21, 1.3, weight: 640, tracking: -0.55)
        case .xl: Self(25, 1.2, weight: 640, tracking: -0.8)
        case .xl2: Self(compact ? 28 : 32, 1.15, weight: 640, tracking: -1)
        case .xl3: Self(compact ? 34 : 40, 1.1, weight: 640, tracking: -1.4)
        case .md, nil: Self(17, 1.4, weight: 640, tracking: -0.2)
        }
    }
}

/// The system font at a CSS weight, italic, monospaced or with tabular
/// figures. The monospaced face is the platform's monospaced system font
/// (upstream's `ui-monospace`) at the nearest named weight.
func textPlatformFont(size: CGFloat, weight: CGFloat, italic: Bool = false, mono: Bool = false,
                      tabular: Bool = false) -> CTFont {
    let size = size.isFinite && size > 0 ? size : 16
    var descriptor: CTFontDescriptor
    if mono {
        descriptor = CTFontCopyFontDescriptor(monospacedSystemFont(size: size, weight: weight))
    } else {
        descriptor = CTFontCopyFontDescriptor(layoutPlatformFont(size: size, weight: weight))
    }
    if italic, let slanted = CTFontDescriptorCreateCopyWithSymbolicTraits(descriptor, .traitItalic, .traitItalic) {
        descriptor = slanted
        if !mono {
            descriptor = CTFontDescriptorCreateCopyWithVariation(descriptor, 0x77676874 as CFNumber, weight)
        }
    }
    if tabular {
        descriptor = CTFontDescriptorCreateCopyWithFeature(descriptor, kNumberSpacingType as CFNumber,
                                                           kMonospacedNumbersSelector as CFNumber)
    }
    return CTFontCreateWithFontDescriptor(descriptor, size, nil)
}

/// The platform's monospaced system font at the named weight nearest a CSS weight.
private func monospacedSystemFont(size: CGFloat, weight: CGFloat) -> CTFont {
    #if canImport(UIKit)
    let named: UIFont.Weight = weight >= 800 ? .heavy : weight >= 700 ? .bold : weight >= 600 ? .semibold
        : weight >= 500 ? .medium : .regular
    return UIFont.monospacedSystemFont(ofSize: size, weight: named) as CTFont
    #else
    let named: NSFont.Weight = weight >= 800 ? .heavy : weight >= 700 ? .bold : weight >= 600 ? .semibold
        : weight >= 500 ? .medium : .regular
    return NSFont.monospacedSystemFont(ofSize: size, weight: named) as CTFont
    #endif
}

/// The font's own line height: ascent, descent and leading.
func naturalLineHeight(of font: CTFont) -> CGFloat {
    CTFontGetAscent(font) + CTFontGetDescent(font) + CTFontGetLeading(font)
}

extension View {
    /// CSS `line-height` for this text in `font`: each line is `points`
    /// tall, its glyphs centred in it (half the space above, half below),
    /// so the text is as tall as CSS's line boxes. nil keeps the inherited
    /// line spacing.
    @ViewBuilder func textLineHeight(_ points: CGFloat?, font: CTFont) -> some View {
        if let points, points.isFinite, points > 0 {
            let spacing = max(0, points - naturalLineHeight(of: font))
            CSSLineBox(lineHeight: points, spacing: spacing) {
                lineSpacing(spacing)
                // A line of the font as SwiftUI sets it (its own rounding).
                SwiftUI.Text(verbatim: "A").font(Font(font)).fixedSize().hidden().accessibilityHidden(true)
            }
        } else {
            self
        }
    }
}

/// Lays out a text (the first subview) as CSS line boxes: it counts the
/// text's lines from its height and the height of one line of the font (the
/// second subview, never drawn), and reports `lineHeight` per line.
private struct CSSLineBox: Layout {
    let lineHeight: CGFloat
    let spacing: CGFloat

    private func measure(_ proposal: ProposedViewSize, _ subviews: Subviews) -> (text: CGSize, line: CGFloat, lines: Int) {
        guard let text = subviews.first, let probe = subviews.dropFirst().first else { return (.zero, 0, 0) }
        let size = text.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil))
        let line = max(1, probe.sizeThatFits(.unspecified).height)
        guard size.height > 0.5 else { return (size, line, 0) }
        return (size, line, max(1, Int(((size.height + spacing) / (line + spacing)).rounded())))
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let (text, _, lines) = measure(proposal, subviews)
        return CGSize(width: text.width, height: CGFloat(lines) * lineHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let (text, line, _) = measure(ProposedViewSize(width: bounds.width, height: nil), subviews)
        subviews.first?.place(at: CGPoint(x: bounds.minX, y: bounds.minY + (lineHeight - line) / 2), anchor: .topLeading,
                              proposal: ProposedViewSize(width: bounds.width, height: text.height))
        subviews.dropFirst().first?.place(at: bounds.origin, anchor: .topLeading, proposal: .zero)
    }
}

/// A string compared by its UTF-8 bytes. `String` equality is canonical
/// equivalence, and SwiftUI compares a view's stored properties with it, so a
/// view that stores only the string keeps drawing and selecting the old bytes
/// when the source changes to an equivalent spelling (a composed "é" replaced
/// by "e" and a combining accent). Drawn text takes `.id(ExactText)`.
struct ExactText: Hashable {
    let text: String

    static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.text.utf8.count == rhs.text.utf8.count && lhs.text.utf8.elementsEqual(rhs.text.utf8)
    }

    func hash(into hasher: inout Hasher) {
        hasher.combine(text.utf8.count)
        for byte in text.utf8.prefix(32) { hasher.combine(byte) }
    }
}

/// How a run of words draws: its metrics and colour, the marks the whole
/// text has (italic, line-through, tabular figures), and the weight its
/// `**strong**` runs take (upstream's `--_openui-intelligent-strong-weight`).
struct WordStyle: Equatable, Sendable {
    var metrics: TextMetrics
    var color: ThemeColor
    var italic = false
    var strike = false
    var tabular = false
    var strong: CGFloat = 640

    /// The base font, with no inline marks.
    var baseFont: CTFont {
        textPlatformFont(size: metrics.size, weight: metrics.weight, italic: italic, tabular: tabular)
    }

    /// A run's font: strong runs at the strong weight, code at 0.88em in the
    /// monospaced face, emphasis italic.
    func ctFont(for intent: InlinePresentationIntent) -> CTFont {
        let code = intent.contains(.code)
        return textPlatformFont(size: code ? metrics.size * 0.88 : metrics.size,
                                weight: intent.contains(.stronglyEmphasized) ? strong : metrics.weight,
                                italic: italic || intent.contains(.emphasized), mono: code, tabular: tabular)
    }
}

extension EnvironmentValues {
    /// The paragraph a component sits in (a Text with inline components):
    /// an inline Link, Math or plain text takes its type and ink.
    @Entry var paragraphType: WordStyle? = nil
}

/// Words with inline marks, drawn in one style, selectable.
struct StyledWords: View {
    let words: AttributedString
    var style: WordStyle
    /// Collapse whitespace as CSS does; `true` keeps line breaks
    /// (`white-space: pre-line`); nil draws the words as they are.
    var preserveLines: Bool? = false
    /// The words' exact bytes, so SwiftUI sees an equivalent respelling as a change.
    private let exact: ExactText
    @Environment(\.intelligentTheme) private var theme

    init(_ words: AttributedString, style: WordStyle, preserveLines: Bool? = false) {
        self.words = words
        self.style = style
        self.preserveLines = preserveLines
        exact = ExactText(text: String(words.characters))
    }

    init(words: AttributedString, metrics: TextMetrics, color: ThemeColor, strong: CGFloat = 640) {
        self.init(words, style: WordStyle(metrics: metrics, color: color, strong: strong))
    }

    var body: some View {
        let (text, isEmpty) = rendered(theme: theme)
        text
            .foregroundStyle(style.color.color)
            .tint(style.color.color)
            .textLineHeight(style.metrics.height, font: style.baseFont)
            .textSelection(.enabled)
            // Recreate the native text view when the drawn bytes change, even to an
            // equivalent spelling that AttributedString equality treats as unchanged.
            .id(exact)
            .frame(height: isEmpty ? 0 : nil)
    }

    /// The SwiftUI text and whether it draws nothing.
    func rendered(theme: IntelligentTheme) -> (SwiftUI.Text, Bool) {
        let visible = preserveLines.map { InlineText.whitespace(words, preserveLines: $0) } ?? words
        var styled = visible
        for run in visible.runs {
            let intent = run.inlinePresentationIntent ?? []
            if intent.contains(.code) { styled[run.range].backgroundColor = theme.surface.color }
            styled[run.range].inlinePresentationIntent = nil
            styled[run.range].font = run.font ?? Font(style.ctFont(for: intent))
            if style.strike || intent.contains(.strikethrough) { styled[run.range].strikethroughStyle = .single }
            if run.link != nil { styled[run.range].underlineStyle = .init(pattern: .solid, color: theme.borderStrong.color) }
        }
        return (SwiftUI.Text(styled).tracking(style.metrics.tracking), visible.characters.isEmpty)
    }
}

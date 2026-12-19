// The type the text components draw with: upstream's font sizes, CSS line
// heights, weights (the system font is variable, so any CSS weight) and the
// inline marks (strong, emphasis, code, strike, links) of shared/text.ts.
// Fonts are Core Text fonts, so SwiftUI draws and Core Text measures the
// same glyphs (InlineParagraph lays out mixed text with them).
import CoreText
import OpenUI
import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// A size, a CSS line height in points (nil inherits it), a CSS weight and tracking.
package struct TextMetrics: Equatable, Sendable {
    var size: CGFloat
    var height: CGFloat?
    var weight: CGFloat = 400
    var tracking: CGFloat = 0

    /// `factor` is the CSS unitless line height.
    package init(_ size: CGFloat, _ factor: CGFloat? = nil, weight: CGFloat = 400, tracking: CGFloat = 0) {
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
@MainActor
func textPlatformFont(size: CGFloat, weight: CGFloat, italic: Bool = false, mono: Bool = false,
                      tabular: Bool = false) -> CTFont {
    FontCache.shared.font(.text(size: size, weight: weight, italic: italic, mono: mono, tabular: tabular))
}

/// Fonts by their parameters: a CTFont with a variation axis is costly to make, and every
/// text view asks for its font on each update. Views ask from `body`, on the main actor.
@MainActor
final class FontCache {
    static let shared = FontCache()
    /// The most fonts kept. The library's own type takes a few dozen, but an SvgText's size is
    /// the model's, so a drawing can ask for any number of them.
    static let limit = 256

    struct Key: Hashable {
        var size: CGFloat
        var weight: CGFloat
        var italic = false
        var mono = false
        var tabular = false
        var layout = false

        /// A text font's key (a size that is not a positive number is 16).
        static func text(size: CGFloat, weight: CGFloat, italic: Bool = false, mono: Bool = false,
                         tabular: Bool = false) -> Self {
            Self(size: size.isFinite && size > 0 ? size : 16, weight: weight, italic: italic, mono: mono, tabular: tabular)
        }
    }

    private var fonts: [Key: CTFont] = [:]
    var count: Int { fonts.count }

    func font(_ key: Key) -> CTFont {
        if let font = fonts[key] { return font }
        let font = key.layout ? makeLayoutPlatformFont(size: key.size, weight: key.weight)
            : makeTextPlatformFont(size: key.size, weight: key.weight, italic: key.italic, mono: key.mono,
                                   tabular: key.tabular)
        // Past the limit start over: the fonts in use come back on their next use.
        if fonts.count >= Self.limit { fonts.removeAll(keepingCapacity: true) }
        fonts[key] = font
        return font
    }
}

@MainActor
private func makeTextPlatformFont(size: CGFloat, weight: CGFloat, italic: Bool, mono: Bool, tabular: Bool) -> CTFont {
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

/// The height TextKit (and so SwiftUI's Text) gives one line of the font, cached by font.
@MainActor
func naturalLineHeight(of font: CTFont) -> CGFloat {
    LineHeightCache.shared.height(of: font)
}

@MainActor
final class LineHeightCache {
    static let shared = LineHeightCache()
    /// Keyed by the font's identity; each entry keeps its font, so the identity is never reused.
    private var heights: [ObjectIdentifier: (font: CTFont, height: CGFloat)] = [:]

    func height(of font: CTFont) -> CGFloat {
        let key = ObjectIdentifier(font)
        if let entry = heights[key] { return entry.height }
        // FontCache makes a font again after it starts over, so bound this the same way.
        if heights.count >= FontCache.limit { heights.removeAll(keepingCapacity: true) }
        // One line of the font as SwiftUI's Text sets it (its own leading and rounding).
        #if canImport(UIKit)
        let height: CGFloat
        if Bundle.main.bundleURL.pathExtension == "appex" {
            // A widget archives just one frame. Measure directly without hosting a second view.
            height = CTFontGetAscent(font) + CTFontGetDescent(font) + CTFontGetLeading(font)
        } else {
            height = UIHostingController(rootView: SwiftUI.Text(verbatim: "A").font(Font(font)).fixedSize())
                .sizeThatFits(in: CGSize(width: 1000, height: 1000)).height
        }
        #else
        let height = NSHostingView(rootView: SwiftUI.Text(verbatim: "A").font(Font(font)).fixedSize()).fittingSize.height
        #endif
        heights[key] = (font, height)
        return height
    }
}

extension View {
    /// CSS `line-height` for this text in `font`: each line is `points` tall, its glyphs
    /// centred in it. SwiftUI's line spacing puts the extra space between lines; half of it
    /// above the first line and half below the last make CSS's line boxes. nil keeps the
    /// inherited line spacing.
    @ViewBuilder func textLineHeight(_ points: CGFloat?, font: CTFont) -> some View {
        if let points, points.isFinite, points > 0 {
            let extra = points - naturalLineHeight(of: font)
            // A line height under the font's own (a tight title) trims half the difference
            // above and below; between lines SwiftUI keeps the font's own spacing.
            lineSpacing(max(0, extra)).padding(.vertical, extra / 2)
        } else {
            self
        }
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

extension ExactText {
    init(_ text: String) { self.init(text: text) }

    /// The bytes of a text that is not precomposed, nil for one that is. Two equivalent
    /// spellings differ in bytes only when one of them is not precomposed, so this differs
    /// between them while precomposed texts (a changing number) share one identity.
    init?(respelling text: String) {
        guard !text.utf8.elementsEqual(text.precomposedStringWithCanonicalMapping.utf8) else { return nil }
        self.init(text: text)
    }
}

/// How a run of words draws: its metrics and colour, the marks the whole
/// text has (italic, line-through, tabular figures), and the weight its
/// `**strong**` runs take (upstream's `--_openui-intelligent-strong-weight`).
package struct WordStyle: Equatable, Sendable {
    var metrics: TextMetrics
    var color: ThemeColor
    var italic = false
    var strike = false
    var tabular = false
    var strong: CGFloat = 640

    /// The base font, with no inline marks.
    @MainActor var baseFont: CTFont {
        textPlatformFont(size: metrics.size, weight: metrics.weight, italic: italic, tabular: tabular)
    }

    /// A run's font: strong runs at the strong weight, code at 0.88em in the
    /// monospaced face, emphasis italic.
    @MainActor func ctFont(for intent: InlinePresentationIntent) -> CTFont {
        FontCache.shared.font(fontKey(for: intent))
    }

    /// The parameters of a run's font.
    func fontKey(for intent: InlinePresentationIntent) -> FontCache.Key {
        let code = intent.contains(.code)
        return .text(size: code ? metrics.size * 0.88 : metrics.size,
                     weight: intent.contains(.stronglyEmphasized) ? strong : metrics.weight,
                     italic: italic || intent.contains(.emphasized), mono: code, tabular: tabular)
    }
}

extension WordStyle {
    package init(metrics: TextMetrics, color: ThemeColor) {
        self.init(metrics: metrics, color: color, italic: false)
    }
}

extension EnvironmentValues {
    /// The paragraph a component sits in (a Text with inline components):
    /// an inline Link, Math or plain text takes its type and ink.
    @Entry var paragraphType: WordStyle? = nil

    /// WidgetKit cannot archive the platform views that back text selection.
    @Entry public var intelligentTextSelectionEnabled = true
}

/// Words with inline marks, drawn in one style, selectable.
package struct StyledWords: View {
    let words: AttributedString
    var style: WordStyle
    /// Collapse whitespace as CSS does; `true` keeps line breaks
    /// (`white-space: pre-line`); nil draws the words as they are.
    var preserveLines: Bool? = false
    /// The words' exact bytes when they are not precomposed, so SwiftUI sees an equivalent
    /// respelling as a change.
    private let spelling: ExactText?
    @Environment(\.intelligentTheme) private var theme

    package init(_ words: AttributedString, style: WordStyle, preserveLines: Bool? = false) {
        self.words = words
        self.style = style
        self.preserveLines = preserveLines
        spelling = ExactText(respelling: String(words.characters))
    }

    init(words: AttributedString, metrics: TextMetrics, color: ThemeColor, strong: CGFloat = 640) {
        self.init(words, style: WordStyle(metrics: metrics, color: color, strong: strong))
    }

    @ViewBuilder
    package var body: some View {
        let (text, isEmpty) = rendered(theme: theme)
        let styled = text
            .foregroundStyle(style.color.color)
            .tint(style.color.color)
            .textLineHeight(style.metrics.height, font: style.baseFont)
            .selectableOnceComplete()
            .frame(height: isEmpty ? 0 : nil)
        // Recreate the native text view only when the drawn bytes are not precomposed,
        // so an equivalent respelling that AttributedString equality treats as unchanged
        // redraws, while precomposed text avoids an explicit custom `.id(...)` wrapper
        // that WidgetKit cannot match across timeline archives for `.numericText()`.
        if let spelling {
            styled.id(spelling)
        } else {
            styled
        }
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

/// Text selection, once the answer is complete. A selectable Text is backed by a platform text
/// view, and making one for every text on every streamed chunk was a large part of a chunk's
/// cost; while the answer streams the text is plain, and it becomes selectable when it ends.
struct SelectableOnceComplete: ViewModifier {
    @Environment(\.openUIIsStreaming) private var isStreaming
    @Environment(\.intelligentTextSelectionEnabled) private var selectionEnabled

    func body(content: Content) -> some View {
        if isStreaming || !selectionEnabled {
            content
        } else {
            content.textSelection(.enabled)
        }
    }
}

extension View {
    func selectableOnceComplete() -> some View { modifier(SelectableOnceComplete()) }
}

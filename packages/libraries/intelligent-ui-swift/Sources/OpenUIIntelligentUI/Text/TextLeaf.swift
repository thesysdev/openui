// The one-line-of-prose components Title, Text, Caption, Label and Link draw
// through: upstream's components/{Title,Text,Caption,Link} and
// react-components' Label, with the type a Card gives its direct text
// (CardTypography) and the paragraph an inline Link sits in.
import OpenUI
import SwiftUI

/// What a text component is, with the props its look reads.
struct TextLeafProps {
    enum Kind: Equatable { case title, text, caption, label, link }

    var kind: Kind
    var text: String
    var titleSize: OIUTitleSize?
    var textSize: OIUTextSize?
    var color: OIUColor?
    var weight: OIUTextWeight?
    var italic = false
    var lineThrough = false
    var tabularNums = false
    var maxLines: Double?
    var url: String?
    /// A Text's list of strings and inline components.
    var parts: [OIUNode]?
}

extension EnvironmentValues {
    /// Inside a Pressable, a Text with `lineThrough` draws muted (a ticked
    /// checklist line). TODO(Pressable): Pressable sets it once it is ported.
    @Entry var insidePressable = false
}

struct TextLeaf: View {
    let props: TextLeafProps
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.intelligentViewport) private var viewport
    @Environment(\.cardTypography) private var card
    @Environment(\.paragraphType) private var inherited
    @Environment(\.layoutFontSize) private var em
    @Environment(\.colorScheme) private var scheme
    @Environment(\.insidePressable) private var insidePressable

    private var metrics: TextMetrics {
        var result: TextMetrics
        switch props.kind {
        case .title: result = .title(props.titleSize, compact: viewport.map { $0.width <= 640 } ?? false)
        case .caption: result = TextMetrics(12, 1.6)
        case .label: result = TextMetrics(16, 1.5, weight: scheme == .dark ? 420 : 440, tracking: -0.16)
        case .link: result = inherited?.metrics ?? TextMetrics(em)
        case .text:
            switch props.textSize {
            case .xs: result = TextMetrics(12, 1.6)
            case .sm: result = TextMetrics(14, 1.55)
            case .md: result = TextMetrics(16, 1.6)
            case .lg: result = TextMetrics(18, 1.55)
            case nil: result = TextMetrics(inherited?.metrics.size ?? em, 1.6)
            }
            result.weight = inherited?.metrics.weight ?? result.weight
        }
        if let card {
            result.size = card.size
            result.height = card.lineHeight
            result.tracking = card.tracking ?? result.tracking
            if props.kind == .title, card.size == 14 { result.weight = 560 }
        }
        guard props.kind == .text else { return result }
        switch props.weight {
        case .normal: result.weight = 440
        case .medium: result.weight = 560
        case .semibold: result.weight = 640
        case nil: break
        }
        return result
    }

    private var foregroundPaint: CSSPaint? {
        ColorValue.foreground(props.color).flatMap(theme.paint)
    }

    private var color: ThemeColor {
        let parentInk = inherited?.color ?? theme.ink
        switch props.kind {
        case .link: return parentInk
        case .label: return theme.ink
        case .title, .text, .caption: break
        }
        switch foregroundPaint {
        case let .color(color): return color
        case .currentColor: return parentInk
        case nil:
            if props.kind == .caption || card?.muted == true { return theme.muted }
            if insidePressable && props.kind == .text && props.lineThrough { return theme.muted }
            return props.kind == .text ? parentInk : theme.ink
        }
    }

    /// `-webkit-line-clamp`: a finite count that rounds to at least 1.
    private var maxLines: Int? {
        guard let n = props.maxLines, n.isFinite, n.rounded() >= 1 else { return nil }
        return Int(exactly: n.rounded())
    }

    var style: WordStyle {
        let paragraph = props.kind == .text
        return WordStyle(metrics: metrics, color: color,
                         italic: inherited?.italic == true || paragraph && props.italic,
                         strike: inherited?.strike == true || paragraph && props.lineThrough,
                         tabular: inherited?.tabular == true || props.kind == .title || paragraph && props.tabularNums,
                         strong: props.kind == .title ? 900 : 640)
    }

    private func styled(_ value: AttributedString, preserveLines: Bool? = false) -> StyledWords {
        StyledWords(value, style: style, preserveLines: preserveLines)
    }

    var body: some View {
        switch props.kind {
        case .title:
            let heading: AccessibilityHeadingLevel = switch props.titleSize ?? .md {
            case .sm: .h4
            case .md: .h3
            case .xl3: .h1
            case .lg, .xl, .xl2: .h2
            }
            styled(InlineText.parse(props.text)).accessibilityHeading(heading)
        case .label:
            styled(AttributedString(props.text))
        case .link:
            styled(linkLabel(props.text))
        case .caption:
            styled(InlineText.parse(props.text))
        case .text:
            if let parts = props.parts {
                let parts = InlinePart.parts(parts)
                if parts.contains(where: \.isChild) {
                    let type = style
                    let foreground: ThemeColor? = if case let .color(color) = foregroundPaint { color } else { nil }
                    InlineParagraph(parts: parts, style: type, limit: maxLines)
                        .font(Font(type.baseFont))
                        .intelligentForegroundStyle(foreground)
                        .environment(\.layoutFontSize, type.metrics.size)
                        .environment(\.cardTypography, nil)
                        .environment(\.paragraphType, type)
                } else {
                    let joined = parts.reduce(into: AttributedString()) { $0.append(InlineText.parse($1.string)) }
                    styled(joined, preserveLines: true).lineLimit(maxLines)
                }
            } else {
                styled(InlineText.parse(props.text), preserveLines: true).lineLimit(maxLines)
            }
        }
    }

    /// components/Link: the label (or the URL's host) and a northeast arrow,
    /// linked when the URL is an absolute web URL; else the label alone.
    private func linkLabel(_ label: String) -> AttributedString {
        guard let url = webURL(props.url ?? "") else { return AttributedString(label) }
        let host = URLComponents(url: url, resolvingAgainstBaseURL: false)?.encodedHost ?? ""
        var text = AttributedString(label.isEmpty ? host : label)
        var arrow = AttributedString(" ↗")
        arrow.font = Font(textPlatformFont(size: metrics.size * 0.85, weight: 400))
        text.append(arrow)
        text.link = url
        return text
    }
}

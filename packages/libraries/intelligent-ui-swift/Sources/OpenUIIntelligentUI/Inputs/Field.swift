// upstream's components/Field: a control in its label (14/560, line height 1.4, a required
// asterisk) and its error (13/18 danger with a 14-point circle-alert), 8 points apart; bare when it
// has neither. And the one look every field control takes from react-components' large Input
// (field.styles.ts): 40 points tall, 7 by 12 padding, the md radius, a 2% ink fill and a 12% ink
// border, a 30% border and 6% ring on focus, danger on error.
import SwiftUI

@_spi(OpenUIIntelligentUIParts) public struct OIUField<Content: View>: View {
    let label: String?
    var required = false
    let error: String?
    @ViewBuilder let content: Content
    @Environment(\.intelligentTheme) private var theme

    public init(label: String?, required: Bool = false, error: String?, @ViewBuilder content: () -> Content) {
        self.label = label
        self.required = required
        self.error = error
        self.content = content()
    }

    public var body: some View {
        if label?.isEmpty == false || error != nil {
            VStack(alignment: .leading, spacing: 8) {
                if let label, !label.isEmpty {
                    OIUFieldLabel(text: label, required: required)
                }
                content
                OIUFieldError(error: error)
            }
            .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        } else {
            content
        }
    }
}

/// A field's label, with the required asterisk 2 points after it.
struct OIUFieldLabel: View {
    let text: String
    let required: Bool
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        (Text(verbatim: text) + Text(verbatim: required ? "\u{2009}*" : ""))
            .font(layoutFont(size: 14, weight: 560))
            .oiuLineHeight(14 * 1.4, size: 14)
            .foregroundStyle(theme.ink.color)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// A field's validation error, under the field.
struct OIUFieldError: View {
    let error: String?
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        if let error {
            HStack(spacing: 6) {
                LucideDrawing(name: "circle-alert", tint: theme.danger.color)?
                    .frame(width: 14, height: 14)
                Text(verbatim: error)
                    .font(.system(size: 13))
                    .oiuLineHeight(18, size: 13)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .foregroundStyle(theme.danger.color)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isStaticText)
        }
    }
}

/// The states a field control draws.
@_spi(OpenUIIntelligentUIParts) public struct OIUFieldState: Equatable {
    var focused = false
    var open = false
    var hovered = false
    var invalid = false
    var enabled = true

    public init(focused: Bool = false, open: Bool = false, hovered: Bool = false, invalid: Bool = false,
                enabled: Bool = true) {
        self.focused = focused
        self.open = open
        self.hovered = hovered
        self.invalid = invalid
        self.enabled = enabled
    }
}

extension View {
    /// The field look around a control (react-components' large Input).
    @_spi(OpenUIIntelligentUIParts) public func oiuFieldBox(_ state: OIUFieldState, theme: IntelligentTheme, height: CGFloat? = 40) -> some View {
        modifier(OIUFieldBox(state: state, theme: theme, height: height))
    }
}

@_spi(OpenUIIntelligentUIParts) public struct OIUFieldBox: ViewModifier {
    let state: OIUFieldState
    let theme: IntelligentTheme
    let height: CGFloat?

    public static let font = layoutFont(size: 16, weight: 440)
    static let horizontalPadding: CGFloat = 12
    public static let verticalPadding: CGFloat = 7

    public func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: theme.radiusMd, style: .circular)
        let border: ThemeColor = !state.enabled ? theme.ink.mixedWithTransparent(0.06)
            : state.invalid ? theme.danger
            : state.focused ? theme.ink.mixedWithTransparent(0.30)
            : theme.ink.mixedWithTransparent(0.12)
        let fill: ThemeColor = !state.enabled ? theme.ink.mixedWithTransparent(0.04)
            : state.hovered || state.open ? theme.ink.mixedWithTransparent(0.04)
            : theme.ink.mixedWithTransparent(0.02)
        let ring: ThemeColor? = !state.enabled ? nil
            : state.invalid ? theme.danger.mixedWithTransparent(0.08)
            : state.focused ? theme.ink.mixedWithTransparent(0.06) : nil
        content
            .font(Self.font)
            .tracking(-0.16)
            .padding(.horizontal, Self.horizontalPadding)
            .padding(.vertical, Self.verticalPadding)
            .frame(minWidth: 0, maxWidth: .infinity, minHeight: height, maxHeight: height, alignment: .leading)
            .background(fill.color, in: shape)
            .overlay { shape.strokeBorder(border.color, lineWidth: 1).allowsHitTesting(false) }
            .background {
                if let ring { shape.inset(by: -1.25).stroke(ring.color, lineWidth: 2.5).allowsHitTesting(false) }
            }
            .contentShape(.interaction, shape)
    }
}

extension View {
    /// CSS `line-height` for text of `size`: the extra space goes between lines and half of it above
    /// the first line and below the last, so a one-line text is `points` tall.
    @_spi(OpenUIIntelligentUIParts) public func oiuLineHeight(_ points: CGFloat, size: CGFloat) -> some View {
        let extra = max(0, points - naturalLineHeight(size: size))
        return lineSpacing(extra).padding(.vertical, extra / 2)
    }
}

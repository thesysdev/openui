// IconButton: upstream's lib/IconButton over components/IconButton (iconButton.styles.ts): a
// 32-point circle with a 16-point glyph. Outline has a border, ghost is muted, solid is ink.
import OpenUI
import SwiftUI

enum OIUIconButtonVariant: String, OpenUIChoice {
    case outline, ghost, solid
}

/// Round icon-only button; label is read aloud. Needs an action.
@OpenUIName("IconButton")
@OpenUIComponent
struct OIUIconButton: View {
    var icon: String
    var action: OpenUIActionPlan?
    var label: String?
    var variant: OIUIconButtonVariant?
    @Environment(\.openUITrigger) private var trigger
    @Environment(\.openUIIsStreaming) private var isStreaming
    @Environment(\.intelligentTheme) private var theme

    /// What it is read as and sends: its label, else its icon.
    var spokenLabel: String {
        if let label, !label.isEmpty { label } else { icon }
    }

    var body: some View {
        let look = IconButtonLook(variant: variant ?? .outline)
        let enabled = !isStreaming
        Button {
            // Needs an action: without one a press does nothing.
            guard let action else { return }
            trigger(spokenLabel, action)
        } label: {
            ZStack {
                LucideDrawing(name: icon, tint: look.glyph(theme, enabled: enabled).color)
            }
            .frame(width: IconButtonLook.glyph, height: IconButtonLook.glyph)
        }
        .buttonStyle(IconButtonStyle(look: look, theme: theme))
        .disabled(!enabled)
        .accessibilityLabel(Text(verbatim: spokenLabel))
        .help(label ?? "")
    }
}

/// IconButton's look. Unlike Button, a disabled IconButton does not fade: react-components'
/// IconButton turns outline and ghost glyphs to `--openui-text-neutral-tertiary` (ink at 20%) and
/// gives ghost a 6% `--openui-border-default` border; solid stays as it is.
struct IconButtonLook: Equatable {
    var variant: OIUIconButtonVariant = .outline

    static let side: CGFloat = 32
    static let glyph: CGFloat = 16
    static let disabledGlyphAlpha = 0.20
    static let disabledGhostBorderAlpha = 0.06

    func glyph(_ theme: IntelligentTheme, enabled: Bool = true) -> ThemeColor {
        if variant == .solid { return theme.onInk }
        if !enabled { return theme.ink.mixedWithTransparent(Self.disabledGlyphAlpha) }
        return variant == .ghost ? theme.muted : theme.ink
    }

    func fill(_ theme: IntelligentTheme, hovered: Bool, pressed: Bool) -> ThemeColor? {
        if variant == .solid { return hovered && !pressed ? theme.inkHover : theme.ink }
        return hovered || pressed ? theme.hover : nil
    }

    func border(_ theme: IntelligentTheme, enabled: Bool = true) -> ThemeColor? {
        switch variant {
        case .outline: theme.border
        case .ghost: enabled ? nil : theme.ink.mixedWithTransparent(Self.disabledGhostBorderAlpha)
        case .solid: theme.ink
        }
    }
}

private struct IconButtonStyle: ButtonStyle {
    let look: IconButtonLook
    let theme: IntelligentTheme

    func makeBody(configuration: Configuration) -> some View {
        Round(configuration: configuration, look: look, theme: theme)
    }

    private struct Round: View {
        let configuration: Configuration
        let look: IconButtonLook
        let theme: IntelligentTheme
        @Environment(\.isEnabled) private var isEnabled
        @Environment(\.controlHoverOverride) private var hoverOverride
        @State private var pointer = false
        private var hovered: Bool { hoverOverride ?? pointer }

        var body: some View {
            configuration.label
                .frame(width: IconButtonLook.side, height: IconButtonLook.side)
                .background {
                    if let fill = look.fill(theme, hovered: isEnabled && hovered, pressed: isEnabled && configuration.isPressed) {
                        Circle().fill(fill.color)
                    }
                }
                .overlay {
                    if let border = look.border(theme, enabled: isEnabled) { Circle().strokeBorder(border.color, lineWidth: 1) }
                }
                .contentShape(.interaction, Circle())
                .onHover { pointer = $0 }
        }
    }
}

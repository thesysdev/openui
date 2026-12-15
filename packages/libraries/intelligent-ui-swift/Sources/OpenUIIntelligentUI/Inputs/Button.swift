// Button: upstream's lib/Button over components/Button (react-components' Button with the kit's
// look, button.styles.ts). A SwiftUI button with the library's own style, so the system supplies
// keyboard activation, the focus ring and the pressed state. The look is a value, so tests read it.
// Timer's buttons draw this look too.
import OpenUI
import SwiftUI

@_spi(OpenUIIntelligentUIParts) public enum OIUButtonVariant: String, OpenUIChoice {
    case solid, outline, soft, ghost
}

@_spi(OpenUIIntelligentUIParts) public enum OIUButtonColor: String, OpenUIChoice {
    case primary, danger, success
}

@_spi(OpenUIIntelligentUIParts) public enum OIUButtonSize: String, OpenUIChoice {
    case sm, md, lg
}

/// icon is a lucide name. Without an action it sends its label to the assistant.
@OpenUIName("Button")
@OpenUIComponent
struct OIUButton: View {
    var label: String
    var action: OpenUIActionPlan?
    var variant: OIUButtonVariant?
    var color: OIUButtonColor?
    var size: OIUButtonSize?
    var icon: String?
    var disabled: Bool?
    var block: Bool?
    @Environment(\.openUITrigger) private var trigger
    @Environment(\.openUIIsStreaming) private var isStreaming

    var body: some View {
        // upstream's `useRunAction`: with no action it sends its label; inside a Form a send
        // checks the fields first (the trigger validates unless the plan only sets state).
        OIUButtonView(label: label, icon: icon, look: ButtonLook(variant: variant ?? .solid, size: size ?? .md, color: color),
                      block: block == true, enabled: disabled != true && !isStreaming, press: trigger.press(label, action))
    }
}

/// Button's look for one variant, size and colour (button.styles.ts).
@_spi(OpenUIIntelligentUIParts) public struct ButtonLook: Equatable {
    var variant: OIUButtonVariant = .solid
    var size: OIUButtonSize = .md
    /// danger or success; primary, the default, is no tone.
    var tone: OIUButtonColor?

    public init(variant: OIUButtonVariant = .solid, size: OIUButtonSize = .md, color: OIUButtonColor? = nil) {
        self.variant = variant
        self.size = size
        tone = color == .primary ? nil : color
    }

    var minHeight: CGFloat {
        switch size {
        case .sm: 32
        case .md: 36
        case .lg: 44
        }
    }

    var fontSize: CGFloat {
        switch size {
        case .sm: 13
        case .md: 14
        case .lg: 15
        }
    }

    static let fontWeight: CGFloat = 560
    static let disabledOpacity = 0.4
    /// react-components' gap between the icon and the label (`--openui-space-xs`, 7px here).
    static let iconGap: CGFloat = 7

    /// Inline padding: the size's, except ghost's tighter 10.
    var horizontalPadding: CGFloat {
        if variant == .ghost { return 10 }
        switch size {
        case .sm: return 12
        case .md: return 16
        case .lg: return 20
        }
    }

    var iconSide: CGFloat { size == .sm ? 14 : 16 }

    private func toneColor(_ theme: IntelligentTheme) -> ThemeColor? {
        switch tone {
        case .danger?: theme.danger
        case .success?: theme.success
        default: nil
        }
    }

    /// The label and icon colour: on ink for solid (the canvas on a tone), else the tone or ink.
    func label(_ theme: IntelligentTheme) -> ThemeColor {
        if variant == .solid { return tone == nil ? theme.onInk : theme.canvas }
        return toneColor(theme) ?? theme.ink
    }

    /// The fill at rest, hovered or pressed. Outline and soft fill the canvas and the surface at
    /// rest; hover is the kit's 5% wash and press its 8%.
    func fill(_ theme: IntelligentTheme, hovered: Bool, pressed: Bool) -> ThemeColor? {
        if variant == .solid {
            if let tone = toneColor(theme) { return tone }
            return pressed || hovered ? theme.inkHover : theme.ink
        }
        // Soft's highlight is the pressed wash on hover too.
        if pressed || hovered && variant == .soft { return theme.pressed }
        if hovered { return theme.hover }
        switch variant {
        case .outline: return theme.canvas
        case .soft: return theme.surface
        default: return nil
        }
    }

    /// A toned solid button brightens on hover (`brightness(1.08)`).
    func brightens(hovered: Bool) -> Bool { hovered && variant == .solid && tone != nil }

    /// Only outline draws a border.
    func border(_ theme: IntelligentTheme) -> ThemeColor? { variant == .outline ? theme.border : nil }
}

/// A Button drawn: the pill, its optional leading glyph and label.
@_spi(OpenUIIntelligentUIParts) public struct OIUButtonView: View {
    let label: String
    var icon: String?
    let look: ButtonLook
    var block = false
    let enabled: Bool
    let press: OpenUIPress
    @Environment(\.intelligentTheme) private var theme

    public var body: some View {
        let ink = look.label(theme)
        OpenUIPressButton(press) {
            HStack(spacing: ButtonLook.iconGap) {
                if let icon, !icon.isEmpty, let glyph = LucideDrawing(name: icon, tint: ink.color) {
                    glyph.frame(width: look.iconSide, height: look.iconSide)
                }
                Text(verbatim: label)
                    .font(layoutFont(size: look.fontSize, weight: ButtonLook.fontWeight))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .foregroundStyle(ink.color)
        }
        .buttonStyle(OIUButtonStyle(look: look, theme: theme, block: block))
        .disabled(!enabled)
        .accessibilityLabel(Text(verbatim: label))
    }
}

extension OIUButtonView {
    /// Timer's controls run locally.
    public init(label: String, icon: String? = nil, look: ButtonLook, block: Bool = false, enabled: Bool,
         press: @escaping @MainActor () -> Void) {
        self.init(label: label, icon: icon, look: look, block: block, enabled: enabled, press: .init(local: label, press))
    }
}

struct OIUButtonStyle: ButtonStyle {
    let look: ButtonLook
    let theme: IntelligentTheme
    let block: Bool

    func makeBody(configuration: Configuration) -> some View {
        Pill(configuration: configuration, look: look, theme: theme, block: block)
    }

    private struct Pill: View {
        let configuration: Configuration
        let look: ButtonLook
        let theme: IntelligentTheme
        let block: Bool
        @Environment(\.isEnabled) private var isEnabled
        @Environment(\.controlHoverOverride) private var hoverOverride
        @State private var pointer = false
        private var hovered: Bool { hoverOverride ?? pointer }

        var body: some View {
            let active = isEnabled && hovered
            let pressed = isEnabled && configuration.isPressed
            configuration.label
                .padding(.horizontal, look.horizontalPadding)
                .padding(.vertical, 4)
                .frame(maxWidth: block ? .infinity : nil, minHeight: look.minHeight)
                .background {
                    if let fill = look.fill(theme, hovered: active, pressed: pressed) {
                        Capsule().fill(fill.color)
                    }
                }
                .overlay {
                    if let border = look.border(theme) { Capsule().strokeBorder(border.color, lineWidth: 1) }
                }
                .brightness(look.brightens(hovered: active) ? 0.08 : 0)
                .contentShape(.interaction, Capsule())
                .opacity(isEnabled ? 1 : ButtonLook.disabledOpacity)
                .onHover { pointer = $0 }
        }
    }
}

extension EnvironmentValues {
    /// Set only by tests: pins the hover state of Button, IconButton and Pressable, as the pointer
    /// over a test window would otherwise decide it. Nil, the default, follows the pointer.
    @Entry var controlHoverOverride: Bool? = nil
}

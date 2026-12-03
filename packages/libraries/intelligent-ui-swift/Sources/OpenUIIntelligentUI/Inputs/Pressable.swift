// Pressable: upstream's lib/Pressable over components/Pressable (pressable.styles.ts). Its content
// is a gap-less column with the tile's padding, background and radius (lg by default), drawn as a
// Box is, so a raw background flips the ink inside. A SwiftUI button around it tracks the press,
// and a control inside keeps its own clicks: the innermost button takes them.
import OpenUI
import SwiftUI

/// Makes any content clickable, such as a tile or a swatch. Needs an action.
@OpenUIName("Pressable")
@OpenUIComponent
struct OIUPressable: View {
    var children: [OIUNode]
    var action: OpenUIActionPlan?
    var selected: Bool?
    var padding: Double?
    var background: OIUColor?
    var radius: OIURadius?
    @Environment(\.openUITrigger) private var trigger
    @Environment(\.openUIIsStreaming) private var isStreaming
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.reducesMotion) private var reducesMotion

    var body: some View {
        let message = PressableText.of(children)
        let look = PressableLook(selected: selected == true,
                                 checklist: LayoutChild.items(children).contains { $0.child?.is(OIURow.self) == true })
        let corner = Radius(radius).map(theme.radius) ?? theme.radiusLg
        Button {
            // Needs an action: without one a press does nothing.
            guard let action else { return }
            trigger(message, action)
        } label: {
            LayoutContainer(props: PanelProps(kind: .box, children: children, gap: 0, padding: padding,
                                              background: background, radius: radius ?? .word(.lg)))
                .environment(\.insidePressable, true)
        }
        .buttonStyle(PressableStyle(look: look, theme: theme, ink: background.flatMap { onColor($0.text) },
                                    shape: RoundedRectangle(cornerRadius: layoutPoints(corner), style: .circular),
                                    reducesMotion: reducesMotion))
        .disabled(isStreaming)
        .accessibilityAddTraits(look.selected ? .isSelected : [])
        .accessibilityLabel(Text(verbatim: message))
    }
}

/// Pressable's wash, ring, badge and scale. A checklist tile, one holding a Row, shows its own
/// check, so selection adds no wash, ring or badge, and it never scales.
struct PressableLook: Equatable {
    var selected: Bool
    var checklist: Bool

    static let badge: CGFloat = 18
    static let badgeInset: CGFloat = 8
    static let tick: CGFloat = 12

    /// The ink wash's opacity.
    func wash(hovered: Bool, pressed: Bool, enabled: Bool) -> Double {
        if selected && checklist { return 0 }
        if enabled && pressed { return 0.08 }
        if enabled && hovered { return 0.05 }
        return selected ? 0.06 : 0
    }

    func scale(hovered: Bool, pressed: Bool, enabled: Bool, reducesMotion: Bool) -> CGFloat {
        guard enabled, !checklist, !reducesMotion else { return 1 }
        if pressed { return 0.98 }
        return hovered ? 1.01 : 1
    }

    var ring: Bool { selected && !checklist }
    var showsBadge: Bool { selected && !checklist }
}

private struct PressableStyle: ButtonStyle {
    let look: PressableLook
    let theme: IntelligentTheme
    /// The flipped ink on a raw background, which the wash, ring and badge use.
    let ink: ThemeColor?
    let shape: RoundedRectangle
    let reducesMotion: Bool

    func makeBody(configuration: Configuration) -> some View {
        Tile(configuration: configuration, style: self)
    }

    private struct Tile: View {
        let configuration: Configuration
        let style: PressableStyle
        @Environment(\.isEnabled) private var isEnabled
        @Environment(\.controlHoverOverride) private var hoverOverride
        @State private var pointer = false
        private var hovered: Bool { hoverOverride ?? pointer }

        var body: some View {
            let look = style.look
            let badgeInk = style.ink ?? style.theme.ink
            // On a raw background the tick contrasts with the flipped ink.
            let tickInk = style.ink.map { $0 == .hex(0xffffff) ? ThemeColor.hex(0x0d0d0d) : ThemeColor.hex(0xffffff) }
                ?? style.theme.onInk
            let pressed = configuration.isPressed
            configuration.label
                .overlay {
                    style.shape.fill(badgeInk.color.opacity(look.wash(hovered: hovered, pressed: pressed, enabled: isEnabled)))
                        .allowsHitTesting(false)
                }
                .overlay {
                    if look.ring {
                        style.shape.strokeBorder(badgeInk.mixedWithTransparent(0.2).color, lineWidth: 1)
                            .allowsHitTesting(false)
                    }
                }
                .overlay(alignment: .topTrailing) {
                    if look.showsBadge {
                        PressableBadge(fill: badgeInk.color, tick: tickInk.color)
                            .padding(PressableLook.badgeInset)
                            .allowsHitTesting(false)
                    }
                }
                .contentShape(.interaction, style.shape)
                .scaleEffect(look.scale(hovered: hovered, pressed: pressed, enabled: isEnabled,
                                        reducesMotion: style.reducesMotion))
                .animation(style.reducesMotion ? nil : .easeOut(duration: 0.12), value: hovered)
                .animation(style.reducesMotion ? nil : .easeOut(duration: 0.12), value: pressed)
                .onHover { pointer = $0 }
        }
    }
}

/// The selected tile's 18-point ink badge with upstream's 12-point tick.
private struct PressableBadge: View {
    let fill: Color
    let tick: Color

    var body: some View {
        Circle()
            .fill(fill)
            .frame(width: PressableLook.badge, height: PressableLook.badge)
            .overlay {
                Canvas { context, size in
                    context.translateBy(x: (size.width - PressableLook.tick) / 2, y: (size.height - PressableLook.tick) / 2)
                    var tickPath = Path()
                    tickPath.move(to: CGPoint(x: 2.5, y: 6.2))
                    tickPath.addLine(to: CGPoint(x: 4.8, y: 8.5))
                    tickPath.addLine(to: CGPoint(x: 9.5, y: 3.5))
                    context.stroke(tickPath, with: .color(tick),
                                   style: StrokeStyle(lineWidth: 1.8, lineCap: .round, lineJoin: .round))
                }
            }
            .accessibilityHidden(true)
    }
}

/// A Pressable's action message: upstream's `textOf(element)`, the tile's text with whitespace
/// collapsed, up to 120 UTF-16 units. It reads the text the library's components show (Text, Title,
/// Caption, Label, Badge, Link, Quote, Markdown, a List's items, the labels of buttons and fields)
/// through the containers, where upstream reads the tile's rendered `innerText`.
@MainActor
enum PressableText {
    static let limit = 120

    static func of(_ nodes: [OIUNode]) -> String {
        var words: [Substring] = []
        var length = 0
        func add(_ text: String, inline: Bool) {
            let plain = inline ? String(InlineText.parse(text).characters) : text
            for word in plain.split(whereSeparator: \.isWhitespace) {
                words.append(word)
                length += word.utf16.count + 1
            }
        }
        var pending = Array(nodes.reversed())
        // Stops once the collapsed text passes the limit; the tree is finite.
        while length <= limit, let node = pending.popLast() {
            switch node.entry {
            case .scalar(let value):
                add(value.displayString, inline: false)
            case .child(let child):
                switch child {
                case OIUIconButton.self, OIUIcon.self, OIUImage.self:
                    continue
                case OIUMarkdown.self:
                    if let markdown = child.component(OIUMarkdown.self) { add(markdown.text, inline: true) }
                case OIUListItem.self:
                    if let item = child.component(OIUListItem.self) {
                        add(item.title, inline: true)
                        if let description = item.description { add(description, inline: true) }
                        pending.append(contentsOf: (item.children ?? []).reversed())
                    }
                case OIUList.self:
                    for entry in child.component(OIUList.self)?.items ?? [] {
                        switch entry {
                        case .text(let text): add(text, inline: true)
                        case .item(let item):
                            add(item.title, inline: true)
                            if let description = item.description { add(description, inline: true) }
                        }
                    }
                case OIUGrid.self:
                    pending.append(contentsOf: (child.component(OIUGrid.self)?.children ?? []).reversed())
                case OIUCarousel.self:
                    pending.append(contentsOf: (child.component(OIUCarousel.self)?.children ?? []).reversed())
                case OIUPressable.self:
                    pending.append(contentsOf: (child.component(OIUPressable.self)?.children ?? []).reversed())
                default:
                    if let text = child.words {
                        add(text, inline: true)
                    } else if let label = child.controlLabel {
                        add(label, inline: false)
                    } else {
                        pending.append(contentsOf: child.layoutChildren.reversed().map { item in
                            switch item.content {
                            case .child(let c): OIUNode.entry(.child(c))
                            case .text(let t): OIUNode.entry(.scalar(.string(t)))
                            }
                        })
                    }
                }
            }
        }
        let joined = words.joined(separator: " ")
        guard joined.utf16.count > limit else { return joined }
        // A cut through a surrogate pair drops the lone half, which a Swift string cannot hold.
        var units = Array(joined.utf16.prefix(limit))
        if let last = units.last, UTF16.isLeadSurrogate(last) { units.removeLast() }
        return String(decoding: units, as: UTF16.self)
    }
}

extension OpenUIChild {
    /// The label a button or a field shows (upstream's `props.label` where it is a string); nil for
    /// other components.
    var controlLabel: String? {
        switch self {
        case OIUButton.self: component(OIUButton.self)?.label
        case OIUCheckbox.self: component(OIUCheckbox.self)?.label
        case OIUInput.self: component(OIUInput.self)?.label
        case OIUTextArea.self: component(OIUTextArea.self)?.label
        case OIUSelect.self: component(OIUSelect.self)?.label
        case OIUSlider.self: component(OIUSlider.self)?.label
        case OIURadioGroup.self: component(OIURadioGroup.self)?.label
        case OIUDatePicker.self: component(OIUDatePicker.self)?.label
        case OIUTimer.self: component(OIUTimer.self)?.label
        default: nil
        }
    }
}

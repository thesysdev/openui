// What the layout containers know about their children, and the environment
// they pass down. A flex parent owns its children's border-box sizes; outside
// one a Box resolves its own width and height.
//
// A child is an `OpenUIChild` (a component) or text. The containers look at a
// child's type, and read the props of the ones whose types this library has
// (`child.component(OIUBox.self)`).
import OpenUI
import SwiftUI

/// One flex item of a container: a component, or a run of text.
public struct LayoutChild: Identifiable {
    enum Content {
        case child(OpenUIChild)
        case text(String)
    }

    /// The item's position in the list, as upstream's `key={i}`; a text run's first position.
    public let id: Int
    let content: Content
    /// The component before this one, skipping text and components that
    /// render nothing in place (CSS sibling selectors skip both).
    let previous: OpenUIChild?

    var child: OpenUIChild? {
        if case let .child(child) = content { child } else { nil }
    }

    /// The flex items of a children list. Upstream renders adjacent text
    /// nodes, which CSS collects into one anonymous flex item, so adjacent
    /// strings, numbers and booleans are one text whose whitespace collapses.
    @MainActor public static func items(_ nodes: [OIUNode]) -> [LayoutChild] {
        var children: [LayoutChild] = []
        var previous: OpenUIChild?
        var text = ""
        var textID = 0
        func flushText() {
            let words = text.unicodeScalars.split { " \t\n\r\u{0c}".unicodeScalars.contains($0) }
            let collapsed = words.map(String.init).joined(separator: " ")
            if !collapsed.isEmpty {
                children.append(LayoutChild(id: textID, content: .text(collapsed), previous: previous))
            }
            text = ""
        }
        for (key, entry) in nodes.map(\.entry).enumerated() {
            switch entry {
            case let .child(child):
                // Upstream's Chart returns null without rows or a category key:
                // no box, no sibling margin, and the text around it is one run.
                if let chart = child.component(OIUChart.self), ChartRows.hasNoRowsOrCategory(chart.input) { continue }
                flushText()
                children.append(LayoutChild(id: key, content: .child(child), previous: previous))
                // A Celebration renders nothing in place, so the next sibling's
                // flow spacing follows the one before it.
                if !child.rendersNothingInPlace { previous = child }
            case let .scalar(value):
                if text.isEmpty { textID = key }
                text += value.displayString
            }
        }
        flushText()
        return children
    }
}

extension OpenUIChild {
    /// Whether the two are the same component instance. A flattened list's position does not say
    /// so: `[@Each(...), Text("z")]` puts another node of the same type at a position when the
    /// list grows. The runtime's node identity is not public, and an `OpenUIChild` is its
    /// references to the node and the session, so the two are the same when their bytes are.
    nonisolated func isSameInstance(as other: OpenUIChild) -> Bool {
        withUnsafeBytes(of: self) { mine in withUnsafeBytes(of: other) { mine.elementsEqual($0) } }
    }
}

extension OIUNode {
    /// The entry: a component or a scalar.
    var entry: OpenUIEntry {
        switch self {
        case .entry(let entry): entry
        }
    }
}

extension LayoutChild {
    /// The child as a view. A text run draws as body text.
    @MainActor public func draw() -> some View {
        Group {
            switch content {
            case let .text(string): Text(verbatim: string)
            case let .child(child): child
            }
        }
        .modifier(CarouselBoundsReporter(child: child))
    }

    /// A Grid or Carousel cell: the child, told it is a cell (a Card or Box in
    /// a cell sizes its type as a card does, and stretches when `stretches`).
    @MainActor func drawCell(stretches: Bool) -> some View {
        draw().environment(\.layoutSlot, child.flatMap { LayoutSlot.cell(of: $0, stretches: stretches) })
    }
}

/// Reports the child's bounds to an enclosing Carousel, which sizes its track to them. Only
/// inside a Carousel: an anchor preference is recomputed across the whole tree on every
/// layout change, so reporting it everywhere made every streamed chunk cost every view.
private struct CarouselBoundsReporter: ViewModifier {
    let child: OpenUIChild?
    @Environment(\.insideCarousel) private var insideCarousel

    func body(content: Content) -> some View {
        if insideCarousel {
            content.transformAnchorPreference(key: CarouselBounds.self, value: .bounds) { bounds, anchor in
                // CSS contains scroll overflow at nested scrollports and at Boxes
                // with explicit radius. Their own bounds still reach the track.
                if let child, child.is(OIUCarousel.self) || child.box?.radius != nil {
                    bounds.removeAll()
                }
                bounds.append(anchor)
            }
        } else {
            content
        }
    }
}

/// What a container tells one direct child that is itself a container (Col,
/// Row, Box or Card): that it is a flex item, or a Grid or Carousel cell. The
/// child reads it and clears it for its own content, so it never reaches a
/// grandchild. Any other child gets nil, so a container inside it (a Box in a
/// Pressable) is nobody's flex item, as upstream's CSS has it.
struct LayoutSlot: Sendable, Equatable {
    /// A flex item: its post-flex size is the parent's (it accepts the height
    /// proposed), and whether that main size is definite for its descendants.
    var flexChild = false
    var definiteHeight = false
    /// A track cell: a grid stretches an auto-sized child in its row; a
    /// carousel item stretches only a direct Card or Pressable.
    var cell = false
    var stretches = false

    @MainActor static func flexItem(_ child: OpenUIChild, definiteHeight: Bool) -> LayoutSlot? {
        child.isContainer ? LayoutSlot(flexChild: true, definiteHeight: definiteHeight) : nil
    }

    @MainActor static func cell(of child: OpenUIChild, stretches: Bool) -> LayoutSlot? {
        child.isContainer ? LayoutSlot(cell: true, stretches: stretches) : nil
    }
}

extension OpenUIChild {
    /// Whether the child is a `T`: `child.is(OIUTitle.self)`.
    func `is`<T: OpenUIComponentType>(_ type: T.Type) -> Bool { typeName == T.openUIComponentName }

    /// A child as a case pattern: `switch child { case OIUTitle.self: ... }`.
    static func ~= <T: OpenUIComponentType>(type: T.Type, child: OpenUIChild) -> Bool { child.is(type) }

    /// A Col, Row, Box or Card.
    var isContainer: Bool { self.is(OIUCol.self) || self.is(OIURow.self) || self.is(OIUBox.self) || self.is(OIUCard.self) }

    /// The child's Box props, when it is a Box.
    var box: OIUBox? { component(OIUBox.self) }

    /// Upstream's Celebration portals its confetti and renders nothing in
    /// place, so CSS sibling and child selectors never see it.
    var rendersNothingInPlace: Bool { typeName == OIUAppComponentName.celebration }

    /// A Row, or a Box in the row direction.
    var isRow: Bool { self.is(OIURow.self) || box?.direction == .row }

    /// The flex items of a container child (Col, Row, Box or Card); none for
    /// anything else.
    var layoutChildren: [LayoutChild] {
        let nodes: [OIUNode]? = switch self {
        case OIUCol.self: component(OIUCol.self)?.children
        case OIURow.self: component(OIURow.self)?.children
        case OIUBox.self: box?.children
        case OIUCard.self: component(OIUCard.self)?.children
        default: nil
        }
        return LayoutChild.items(nodes ?? [])
    }

    /// A Card's border, or a Box with `border: true`.
    var hasBorder: Bool { self.is(OIUCard.self) || box?.border == true }

    /// The padding plus border a Card or Box keeps inside its border box.
    func inset(nestedCard: Bool, compact: Bool) -> CGFloat {
        let padding: Double?, standard: CGFloat
        if self.is(OIUCard.self) {
            padding = component(OIUCard.self)?.padding
            standard = nestedCard || compact ? 16 : 20
        } else {
            padding = box?.padding
            standard = 0
        }
        return layoutPoints(Spacing.points(padding) ?? standard) + (hasBorder ? 1 : 0)
    }

    /// A Title at size sm or md (md is its default).
    var smallTitle: Bool {
        guard let title = component(OIUTitle.self) else { return false }
        return [.sm, .md].contains(title.size ?? .md)
    }

    /// A Button with `block: true`.
    var isBlockButton: Bool {
        component(OIUButton.self)?.block == true
    }

    /// The square side an Icon draws at.
    var iconSide: CGFloat? {
        component(OIUIcon.self).map { OIUIcon.side($0.size) }
    }

    /// The words a text component shows (Title, Text, Caption, Label, Badge,
    /// Link, Quote), for a label that names it; nil for other components.
    var words: String? {
        switch self {
        case OIUTitle.self: component(OIUTitle.self)?.text
        case OIUText.self: component(OIUText.self)?.words
        case OIUCaption.self: component(OIUCaption.self)?.text
        case OIULabel.self: component(OIULabel.self)?.text
        case OIUBadge.self: component(OIUBadge.self)?.text
        case OIULink.self: component(OIULink.self)?.text
        case OIUQuote.self: component(OIUQuote.self)?.text
        default: nil
        }
    }

    /// A Text's or Title's `size` word.
    var textSize: String? {
        switch self {
        case OIUText.self: component(OIUText.self)?.size?.rawValue
        case OIUTitle.self: component(OIUTitle.self)?.size?.rawValue
        default: nil
        }
    }
}

/// What a container tells one of its children (`EnvironmentValues.childContext`).
struct ChildContext: Sendable, Equatable {
    var cardTypography: CardTypography?
    var layoutSlot: LayoutSlot?
    var inOpeningRow = false
    var photoBox = false
    var usesMediaPhotoRatio = false
}

extension EnvironmentValues {
    /// The CSS viewport: the root container's size, or a host's export size.
    @Entry var intelligentViewport: CGSize? = nil
    /// The font size the containers set, in points (a CSS `em`). The
    /// library's containers set it with their font; elsewhere it is 16.
    @Entry var layoutFontSize: CGFloat = 16
    /// What a container tells one child, as one value: a container writes it once for each
    /// child (five separate writes cost each streamed chunk of a long answer five times the
    /// environment bookkeeping). The five below read and write its fields.
    @Entry var childContext = ChildContext()
    // A leaf which sets its own font or line height reads these overrides.
    var cardTypography: CardTypography? {
        get { childContext.cardTypography }
        set { childContext.cardTypography = newValue }
    }
    var layoutSlot: LayoutSlot? {
        get { childContext.layoutSlot }
        set { childContext.layoutSlot = newValue }
    }
    var inOpeningRow: Bool {
        get { childContext.inOpeningRow }
        set { childContext.inOpeningRow = newValue }
    }
    var photoBox: Bool {
        get { childContext.photoBox }
        set { childContext.photoBox = newValue }
    }
    var usesMediaPhotoRatio: Bool {
        get { childContext.usesMediaPhotoRatio }
        set { childContext.usesMediaPhotoRatio = newValue }
    }
    @Entry var insideFlow = false
    @Entry var insideCard = false
    /// Set by Carousel on its track: its descendants report their bounds to it.
    @Entry var insideCarousel = false
    /// WidgetKit does not animate content inside a compositing group between timeline entries.
    @Entry public var intelligentContainerCompositingEnabled = true
}

extension View {
    /// Apply after sizing the container, before adding any outer chrome.
    func clipContainer<S: Shape>(to bounds: S = Rectangle()) -> some View {
        clipShape(bounds).modifier(ContainerCompositing())
    }

    /// `clipContainer` for a control: the whole clipped shape takes presses.
    package func clipControl<S: Shape>(to bounds: S = Rectangle()) -> some View {
        clipShape(bounds).contentShape(.interaction, bounds).modifier(ContainerCompositing())
    }
}

private struct ContainerCompositing: ViewModifier {
    @Environment(\.intelligentContainerCompositingEnabled) private var compositingEnabled

    func body(content: Content) -> some View {
        if compositingEnabled {
            content.compositingGroup()
        } else {
            content
        }
    }
}

public extension View {
    /// The viewport for a windowless export. Apply at the root with the
    /// export dimensions so vw, vh and compact Card sizing work on first draw.
    func intelligentUIViewport(_ size: CGSize) -> some View {
        environment(\.intelligentViewport, size)
    }
}

// MARK: Type

/// The system font at a CSS weight (the system font is variable: its `wght`
/// axis takes any weight).
@MainActor
package func layoutFont(size: CGFloat, weight: CGFloat) -> Font {
    Font(layoutPlatformFont(size: size, weight: weight))
}

@MainActor
func layoutPlatformFont(size: CGFloat, weight: CGFloat) -> CTFont {
    FontCache.shared.font(FontCache.Key(size: size, weight: weight, layout: true))
}

func makeLayoutPlatformFont(size: CGFloat, weight: CGFloat) -> CTFont {
    let system = CTFontCreateUIFontForLanguage(.system, size, nil) ?? CTFontCreateWithName("Helvetica" as CFString, size, nil)
    let descriptor = CTFontDescriptorCreateCopyWithVariation(
        CTFontCopyFontDescriptor(system), 0x77676874 as CFNumber, weight
    )
    return CTFontCreateWithFontDescriptor(descriptor, size, nil)
}

/// The system font's own line height at a size: ascent, descent and leading.
@MainActor
func naturalLineHeight(size: CGFloat) -> CGFloat {
    let font = layoutPlatformFont(size: size, weight: 400)
    return CTFontGetAscent(font) + CTFontGetDescent(font) + CTFontGetLeading(font)
}

extension View {
    /// CSS `line-height` in points for text of `size`: the space beyond the
    /// font's own line height goes between lines. (CSS also puts half of it
    /// above the first line and below the last; SwiftUI's line spacing does not.)
    package func layoutLineHeight(_ points: CGFloat, size: CGFloat) -> some View {
        lineSpacing(max(0, points - naturalLineHeight(size: size)))
    }
}

/// A Card's direct text: a leading Row also opens a Card, and direct
/// default/md Text keeps the card-sized 15/22 body metrics even when it is a
/// muted subtitle.
struct CardTypography: Sendable, Equatable {
    @MainActor private static let openingFont = layoutFont(size: 14, weight: 560)
    @MainActor private static let largeFont = layoutFont(size: 18, weight: 640)

    let font: Font
    let size: CGFloat
    let lineHeight: CGFloat
    let muted: Bool
    let tracking: CGFloat?

    @MainActor init?(child: OpenUIChild, direct: Bool, opener: Bool, subtitle: Bool) {
        let size = child.textSize
        let bodyText = direct && child.is(OIUText.self) && (size == nil || size == "md")
        muted = subtitle
        if opener {
            (font, self.size, lineHeight, tracking) = (Self.openingFont, 14, 20, nil)
        } else if bodyText {
            (font, self.size, lineHeight, tracking) = (.system(size: 15), 15, 22, nil)
        } else if subtitle {
            (font, self.size, lineHeight, tracking) = (.system(size: 13), 13, 18, nil)
        } else if direct && child.is(OIUTitle.self) && !child.smallTitle {
            (font, self.size, lineHeight, tracking) = (Self.largeFont, 18, 24, -0.3)
        } else {
            return nil
        }
    }
}

struct CardText: ViewModifier {
    let typography: CardTypography?
    @Environment(\.intelligentTheme) private var theme

    @ViewBuilder func body(content: Content) -> some View {
        if let typography {
            let text = content.font(typography.font)
                .layoutLineHeight(typography.lineHeight, size: typography.size)
                .environment(\.layoutFontSize, typography.size)
            if typography.muted { text.intelligentForegroundStyle(theme.muted) }
            else if let tracking = typography.tracking { text.tracking(tracking) }
            else { text }
        } else {
            content
        }
    }
}

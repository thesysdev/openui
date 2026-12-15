// The flex container Col, Row, Box and Card share (upstream's styled views
// behind lib/{Col,Row,Box,Card}). Each component hands it the props its lib
// wrapper forwards: Col its children, gap and align; Row also justify and
// wrap; Card its variant and padding; Box every layout prop.
import OpenUI
import SwiftUI

/// The props a container draws with.
@_spi(OpenUIIntelligentUIParts) public struct PanelProps {
    /// `form`: the library's Form, a column whose closing action sits further down.
    public enum Kind { case col, row, box, card, form }

    var kind: Kind
    var children: [OIUNode] = []
    var row = false
    var gap: Double?
    var padding: Double?
    var background: OIUColor?
    var radius: OIURadius?
    var border = false
    var width: OIULength?
    var height: OIULength?
    var align: OIUAlign?
    var justify: OIUJustify?
    var wrap = false
    var soft = false
}

extension PanelProps {
    public init(kind: Kind, children: [OIUNode], gap: Double?) {
        self.init(kind: kind, children: children, row: false, gap: gap)
    }
}

/// A container: its colour scope (a Box's background sets readable ink for
/// its content), the viewport at the root, and the panel.
@_spi(OpenUIIntelligentUIParts) public struct LayoutContainer: View {
    let props: PanelProps

    public init(props: PanelProps) {
        self.props = props
    }

    @Environment(\.intelligentTheme) private var theme
    @Environment(\.intelligentInk) private var inheritedInk
    @Environment(\.intelligentViewport) private var viewport
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.layoutSlot) private var slot
    @State private var rootViewport: CGSize?

    public var body: some View {
        let background = props.kind == .box ? props.background : nil
        let raw = ColorValue.background(background)
        let contrast = background.flatMap { onColor($0.text) }
        let root = statementId == "root" && slot == nil
        // Read the theme below the override, so backgrounds and descendant
        // tokens that depend on ink see the same text colour.
        let panel = LayoutPanel(props: props, background: raw, slot: slot)
            .environment(\.layoutSlot, nil)
            .environment(\.intelligentInk, contrast ?? inheritedInk)
            .environment(\.intelligentViewport, viewport ?? rootViewport)
            .background {
                if root && viewport == nil {
                    Color.clear.containerRelativeFrame([.horizontal, .vertical])
                        .onGeometryChange(for: CGSize.self, of: { $0.size }) { rootViewport = $0 }
                }
            }
            // The program's root hosts Celebration's confetti and counts presses.
            .modifier(CelebrationHost(active: root, viewport: viewport ?? rootViewport))
        if props.kind == .col, root {
            panel.fontDesign(theme.font).intelligentForegroundStyle(theme.ink)
        } else if let contrast {
            panel.intelligentForegroundStyle(contrast)
        } else {
            panel
        }
    }
}

private struct LayoutPanel: View {
    let props: PanelProps
    let background: ColorValue?
    /// What the parent said this container is (read before it was cleared).
    let slot: LayoutSlot?
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.inOpeningRow) private var inOpeningRow
    @Environment(\.intelligentViewport) private var viewport
    @Environment(\.insideFlow) private var nestedFlow
    @Environment(\.insideCard) private var nestedCard
    @Environment(\.photoBox) private var photoBox
    @Environment(\.layoutFontSize) private var fontSize
    @Environment(\.multilineTextAlignment) private var textAlignment

    private var card: Bool { props.kind == .card }
    private var flow: Bool { !props.row && props.gap == nil }

    private func margin(after previous: OpenUIChild?, before child: OpenUIChild) -> CGFloat {
        guard flow, let previous else { return 0 }
        let title = previous.is(OIUTitle.self)
        if title && (child.is(OIUText.self) || child.is(OIUCaption.self)
            || child.isRow && child.layoutChildren.contains { $0.child?.is(OIUBadge.self) == true }) { return theme.spaceInner }
        if previous.is(OIUCaption.self) && child.is(OIUTitle.self) { return theme.spaceTight }
        if title || nestedFlow || card || previous.is(OIUText.self) && child.is(OIUText.self) { return theme.spaceGroup }
        return theme.spaceSection
    }

    private func item(_ child: OpenUIChild, previous: OpenUIChild?, last: Bool) -> FlexItem {
        var item = FlexItem()
        let button = child.is(OIUButton.self), badge = child.is(OIUBadge.self)
        item.nonwrappingCarousel = child.is(OIUCarousel.self)
        item.outOfFlow = child.rendersNothingInPlace
        item.margin = margin(after: previous, before: child)
        // A Form's closing action, a last Button or a last Row holding one, sits the action gap
        // under the fields (form.styles.ts).
        if props.kind == .form, last,
           button || child.is(OIURow.self) && child.layoutChildren.contains(where: { $0.child?.is(OIUButton.self) == true }) {
            item.margin = theme.actionGap - theme.fieldGap
        }
        if badge { item.selfAlignment = props.kind == .row ? .center : .start }
        if props.row && button { item.selfAlignment = .center }
        // A Button keeps to the start of a column, even a centred one; block
        // stretches it, and fills a Row's width.
        if !props.row && button { item.selfAlignment = child.isBlockButton ? .stretch : .start }
        if props.row && button && child.isBlockButton { item.width = .percent(100) }
        if props.kind == .row && badge {
            item.fixed = true
            item.maxWidth = .percent(100)
        }
        if let side = child.iconSide {
            item.width = .points(Double(side))
            item.height = .points(Double(side))
            item.fixed = true
        }
        item.photo = child.is(OIUImage.self)
        item.boxedPhoto = photoBox && item.photo
        if item.photo || child.is(OIUDivider.self) || child.is(OIUCard.self) {
            item.width = .percent(100)
        }
        if child.is(OIUBox.self) || child.is(OIUCard.self) {
            item.minimum = 2 * child.inset(nestedCard: nestedCard || card, compact: viewport.map { $0.width <= 640 } ?? false)
        }
        if child.is(OIUDivider.self) {
            item.height = .points(1)
            // In a Row the rule takes the width its siblings leave: at 100% it would shrink them
            // with it, and a word a point too narrow breaks inside (CSS lets it overflow unseen).
            if props.row {
                item.width = nil
                item.grow = 1
            }
        }
        if child.is(OIUSpacer.self) { item.grow = 1 }
        if let box = child.box {
            item.wrapsColumn = box.direction != .row && box.wrap == true
            item.width = Length(box.width)
            item.height = Length(box.height)
            if let n = box.flex, n.isFinite {
                item.grow = min(Double(Float.greatestFiniteMagnitude), max(0, n))
            } else if case .px? = box.width {
                item.fixed = true
            }
            // :only-child, where a Celebration is absent from the DOM.
            let elements = child.layoutChildren.compactMap(\.child).filter { !$0.rendersNothingInPlace }
            item.photoBox = elements.count == 1 && elements.first?.is(OIUImage.self) == true
        }
        return item
    }

    var body: some View {
        let children = LayoutChild.items(props.children)
        let second = children.lazy.filter { $0.child.map { !$0.rendersNothingInPlace } ?? false }.dropFirst().first?.id
        let last = children.last { $0.child.map { !$0.rendersNothingInPlace } ?? false }?.id
        let row = props.row
        let media = row && children.contains { $0.child?.is(OIUImage.self) == true }
        let align = media ? OIUAlign.start : props.align
            ?? (row ? .center : .stretch)
        let gap = media ? theme.spaceGroupLg : Spacing.points(props.gap) ?? (row ? theme.spaceInner : 0)
        let border = props.border
        let soft = card && props.soft
        let radius = card ? (nestedCard ? theme.radiusLg : theme.radiusXl) : Radius(props.radius).map(theme.radius)
        let flexChild = slot?.flexChild == true
        let cell = slot?.cell == true
        let cardSizedType = card || (cell && flow)
        let em: CGFloat = card ? 14 : fontSize
        let stretchedCell = cell && slot?.stretches == true
        let ownHeight = Length(props.height)
        let definiteHeight = flexChild ? slot?.definiteHeight == true
            : stretchedCell || ownHeight?.isDefinite(in: true) == true
        let inset = insetOf(nestedCard: nestedCard, compact: false)
        let layout = FlexLayout(row: row, align: align,
                                justify: props.justify ?? .start,
                                wrap: props.wrap, gap: layoutPoints(gap),
                                inset: inset, viewport: viewport, em: em,
                                acceptsHeight: flexChild || stretchedCell, definiteHeight: definiteHeight,
                                narrowInset: card ? insetOf(nestedCard: nestedCard, compact: true) : nil,
                                ownWidth: flexChild ? nil : Length(props.width),
                                ownHeight: flexChild ? nil : ownHeight)
        let shape = RoundedRectangle(cornerRadius: layoutPoints(radius ?? 0), style: .circular)
        let fill = card ? CSSPaint.color(soft ? theme.surface : theme.canvas) : background.flatMap(theme.paint)
        let entries: [PanelEntry] = children.map { entry in
            guard let child = entry.child else { return PanelEntry(entry: entry, item: FlexItem(), view: nil) }
            let item = item(child, previous: entry.previous, last: entry.id == last)
            let previous = entry.previous
            let openingTitle = child.smallTitle && (card && previous == nil || inOpeningRow)
            let subtitle = (child.is(OIUText.self) || child.is(OIUCaption.self))
                && previous?.smallTitle == true && (card && entry.id == second || inOpeningRow)
            // The post-flex main size is definite in a definite column.
            // A stretched auto cross size is definite for its descendants.
            let childHeight = item.height?.isDefinite(in: definiteHeight) == true
            let stretches = row && item.stretches(inRow: true, align: align)
            let definite = childHeight || (!row && definiteHeight) || stretches || row && item.photo
            let typography = CardTypography(child: child, direct: cardSizedType, opener: openingTitle, subtitle: subtitle)
            let view = FlexChild(id: entry.id, child: child, typography: typography,
                                 subtitlePadding: subtitle && !flow ? 2 : 0,
                                 openingRow: inOpeningRow || card && previous == nil && child.isRow,
                                 slot: LayoutSlot.flexItem(child, definiteHeight: definite),
                                 photoBox: row && item.photoBox,
                                 mediaRatio: (row && item.photo) || item.boxedPhoto)
            return PanelEntry(entry: entry, item: item, view: view)
        }
        let content = PanelStack(entries: entries, layout: layout)
        .environment(\.insideFlow, flow || nestedFlow)
        .environment(\.insideCard, card || nestedCard)
        .multilineTextAlignment(!row && align == .end ? .trailing :
                                !row && align == .center ? .center : textAlignment)
        .clipContainer(to: shape.inset(by: border || card ? 1 : 0))
        .background {
            switch fill {
            case let .color(color): shape.fill(color.color)
            case .currentColor: shape.fill(.foreground)
            case nil: EmptyView()
            }
        }
        .overlay { if (border || card) && !soft { shape.strokeBorder(theme.border.color, lineWidth: 1) } }
        if card {
            content.font(.system(size: 14))
                .layoutLineHeight(14 * 1.55, size: 14)
                .environment(\.layoutFontSize, 14)
        } else {
            content
        }
    }

    /// The panel's own padding plus border (a Card's default padding is 20,
    /// 16 when nested or on a narrow screen).
    private func insetOf(nestedCard: Bool, compact: Bool) -> CGFloat {
        let standard: CGFloat = card ? (nestedCard || compact ? 16 : 20) : 0
        return layoutPoints(Spacing.points(props.padding) ?? standard) + (props.border || card ? 1 : 0)
    }
}

/// A child of a container and its flex item; `view` is nil for a run of text.
private struct PanelEntry: Identifiable {
    let entry: LayoutChild
    let item: FlexItem
    let view: FlexChild?
    var id: Int { entry.id }
}

/// A container's children in its flex layout. (A SwiftUI VStack for plain columns measured
/// slower: it probes each child's flexibility, where the flex layout caches one plan per
/// proposal.)
private struct PanelStack: View {
    let entries: [PanelEntry]
    let layout: FlexLayout

    var body: some View {
        layout {
            ForEach(entries) { entry in
                Group {
                    if let view = entry.view { view.equatable() } else { entry.entry.draw() }
                }
                .layoutValue(key: FlexItem.self, value: entry.item)
            }
        }
    }
}

/// One component in a container, with what the container tells it. Equal when it is the same
/// node told the same things: a node redraws itself when its own content changes, so a
/// container's update (a streamed chunk that adds a sibling) skips the children it did not touch.
private struct FlexChild: View, Equatable {
    /// The child's position in its container.
    let id: Int
    let child: OpenUIChild
    let typography: CardTypography?
    let subtitlePadding: CGFloat
    let openingRow: Bool
    let slot: LayoutSlot?
    let photoBox: Bool
    let mediaRatio: Bool

    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.id == rhs.id && lhs.child.isSameInstance(as: rhs.child) && lhs.typography == rhs.typography
            && lhs.subtitlePadding == rhs.subtitlePadding && lhs.openingRow == rhs.openingRow
            && lhs.slot == rhs.slot && lhs.photoBox == rhs.photoBox && lhs.mediaRatio == rhs.mediaRatio
    }

    @Environment(\.insideCarousel) private var insideCarousel

    var body: some View {
        let context = ChildContext(cardTypography: typography, layoutSlot: slot, inOpeningRow: openingRow,
                                   photoBox: photoBox, usesMediaPhotoRatio: mediaRatio)
        // Most children take no card type, no subtitle padding and sit outside a Carousel: they
        // are drawn bare, with the one environment write. Each wrapper a child does not need
        // would still cost every streamed chunk of a long answer.
        if typography == nil, subtitlePadding == 0, !insideCarousel {
            child.environment(\.childContext, context)
        } else if subtitlePadding == 0, !insideCarousel {
            // A Card's direct child: its type only.
            child.modifier(CardText(typography: typography)).environment(\.childContext, context)
        } else {
            LayoutChild(id: 0, content: .child(child), previous: nil).draw()
                .modifier(CardText(typography: typography))
                .padding(.top, subtitlePadding)
                .environment(\.childContext, context)
        }
    }
}

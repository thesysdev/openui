// The flex container Col, Row, Box and Card share (upstream's styled views
// behind lib/{Col,Row,Box,Card}). Each component hands it the props its lib
// wrapper forwards: Col its children, gap and align; Row also justify and
// wrap; Card its variant and padding; Box every layout prop.
import OpenUI
import SwiftUI

/// The props a container draws with.
struct PanelProps {
    /// `form`: the library's Form, a column whose closing action sits further down.
    enum Kind { case col, row, box, card, form }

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

/// A container: its colour scope (a Box's background sets readable ink for
/// its content), the viewport at the root, and the panel.
struct LayoutContainer: View {
    let props: PanelProps
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.intelligentInk) private var inheritedInk
    @Environment(\.intelligentViewport) private var viewport
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.layoutSlot) private var slot
    @State private var rootViewport: CGSize?

    var body: some View {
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
        let title = previous.typeName == "Title"
        if title && (child.typeName == "Text" || child.typeName == "Caption"
            || child.isRow && child.layoutChildren.contains { $0.child?.typeName == "Badge" }) { return theme.spaceInner }
        if previous.typeName == "Caption" && child.typeName == "Title" { return theme.spaceTight }
        if title || nestedFlow || card || previous.typeName == "Text" && child.typeName == "Text" { return theme.spaceGroup }
        return theme.spaceSection
    }

    private func item(_ child: OpenUIChild, previous: OpenUIChild?, last: Bool) -> FlexItem {
        var item = FlexItem()
        let type = child.typeName
        item.nonwrappingCarousel = type == "Carousel"
        item.outOfFlow = child.rendersNothingInPlace
        item.margin = margin(after: previous, before: child)
        // A Form's closing action, a last Button or a last Row holding one, sits the action gap
        // under the fields (form.styles.ts).
        if props.kind == .form, last,
           type == "Button" || type == "Row" && child.layoutChildren.contains(where: { $0.child?.typeName == "Button" }) {
            item.margin = theme.actionGap - theme.fieldGap
        }
        if type == "Badge" { item.selfAlignment = props.kind == .row ? .center : .start }
        if props.row && type == "Button" { item.selfAlignment = .center }
        // A Button keeps to the start of a column, even a centred one; block
        // stretches it, and fills a Row's width.
        if !props.row && type == "Button" { item.selfAlignment = child.isBlockButton ? .stretch : .start }
        if props.row && type == "Button" && child.isBlockButton { item.width = .percent(100) }
        if props.kind == .row && type == "Badge" {
            item.fixed = true
            item.maxWidth = .percent(100)
        }
        if type == "Icon", let side = child.iconSide {
            item.width = .points(Double(side))
            item.height = .points(Double(side))
            item.fixed = true
        }
        item.photo = type == "Image"
        item.boxedPhoto = photoBox && item.photo
        if item.photo || ["Divider", "Card", "HtmlView", "YouTube"].contains(type) {
            item.width = .percent(100)
        }
        if type == "Box" || type == "Card" {
            item.minimum = 2 * child.inset(nestedCard: nestedCard || card, compact: viewport.map { $0.width <= 640 } ?? false)
        }
        if type == "Divider" { item.height = .points(1) }
        if type == "Spacer" { item.grow = 1 }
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
            item.photoBox = elements.count == 1 && elements.first?.typeName == "Image"
        }
        return item
    }

    var body: some View {
        let children = LayoutChild.items(props.children)
        let second = children.lazy.filter { $0.child.map { !$0.rendersNothingInPlace } ?? false }.dropFirst().first?.id
        let last = children.last { $0.child.map { !$0.rendersNothingInPlace } ?? false }?.id
        let row = props.row
        let media = row && children.contains { $0.child?.typeName == "Image" }
        let align = media ? FlexAlign.start : props.align.flatMap { FlexAlign(rawValue: $0.rawValue) }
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
                                justify: props.justify.flatMap { FlexJustify(rawValue: $0.rawValue) } ?? .start,
                                wrap: props.wrap, gap: layoutPoints(gap),
                                inset: inset, viewport: viewport, em: em,
                                acceptsHeight: flexChild || stretchedCell, definiteHeight: definiteHeight,
                                narrowInset: card ? insetOf(nestedCard: nestedCard, compact: true) : nil,
                                ownWidth: flexChild ? nil : Length(props.width),
                                ownHeight: flexChild ? nil : ownHeight)
        let shape = RoundedRectangle(cornerRadius: layoutPoints(radius ?? 0), style: .circular)
        let fill = card ? CSSPaint.color(soft ? theme.surface : theme.canvas) : background.flatMap(theme.paint)
        let content = layout {
            ForEach(children) { entry in
                switch entry.content {
                case .text:
                    entry.draw()
                case let .child(child):
                    let previous = entry.previous
                    let openingTitle = child.smallTitle && (card && previous == nil || inOpeningRow)
                    let subtitle = (child.typeName == "Text" || child.typeName == "Caption")
                        && previous?.smallTitle == true && (card && entry.id == second || inOpeningRow)
                    let item = item(child, previous: previous, last: entry.id == last)
                    // The post-flex main size is definite in a definite column.
                    // A stretched auto cross size is definite for its descendants.
                    let childHeight = item.height?.isDefinite(in: definiteHeight) == true
                    let stretches = row && item.stretches(inRow: true, align: align)
                    let definite = childHeight || (!row && definiteHeight) || stretches || row && item.photo
                    let typography = CardTypography(child: child, direct: cardSizedType, opener: openingTitle,
                                                    subtitle: subtitle)
                    entry.draw()
                        .modifier(CardText(typography: typography))
                        .environment(\.cardTypography, typography)
                        .padding(.top, subtitle && !flow ? 2 : 0)
                        .environment(\.inOpeningRow, inOpeningRow || card && previous == nil && child.isRow)
                        .environment(\.layoutSlot, LayoutSlot.flexItem(child, definiteHeight: definite))
                        .environment(\.photoBox, row && item.photoBox)
                        .environment(\.usesMediaPhotoRatio, (row && item.photo) || item.boxedPhoto)
                        .layoutValue(key: FlexItem.self, value: item)
                }
            }
        }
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

// ListItem: upstream's lib/List ListItem over components/List's item. Its
// title (medium weight when any item of the list is rich), an optional muted
// description, and its children: inline children share a line, each block
// child takes a line of its own (ListChildrenLayout). A List draws its
// items; on its own a ListItem shows its content.
import OpenUI
import SwiftUI

extension EnvironmentValues {
    /// A rich item (one with a description or children) gives the titles
    /// below it medium weight.
    @Entry var richListTitle = false
}

/// marker replaces the bullet or number, e.g. a time or an emoji.
@OpenUIName("ListItem")
@OpenUIComponent
struct OIUListItem: View {
    var title: String
    var description: String?
    var marker: String?
    var children: [OIUNode]?
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.richListTitle) private var rich
    @Environment(\.layoutFontSize) private var em

    /// A description or children make an item rich.
    var isRich: Bool { description?.isEmpty == false || children != nil }

    /// Whether a child takes a line of its own: everything but the inline
    /// components, a non-block Button or SegmentedControl, and an inline Math.
    @MainActor private static func isBlock(_ child: OpenUIChild) -> Bool {
        switch child.typeName {
        case "Badge", "Link", "Icon", "IconButton", "Label", "Checkbox", "Popover": false
        case "Button": child.isBlockButton
        // TODO(SegmentedControl): read its `block` once ported.
        case "SegmentedControl": false
        case "Math": child.component(OIUMath.self)?.inline != true
        default: true
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            StyledWords(words: InlineText.parse(title), metrics: TextMetrics(em, weight: rich ? 560 : 400),
                        color: theme.ink)
            if let description, !description.isEmpty {
                StyledWords(words: InlineText.parse(description), metrics: TextMetrics(em * 0.93, 1.55),
                            color: theme.muted)
                    .padding(.top, 2)
            }
            if let children {
                ListChildrenLayout {
                    ForEach(LayoutChild.items(children)) { item in
                        switch item.content {
                        case let .child(child):
                            child.layoutValue(key: ListBlock.self, value: Self.isBlock(child))
                        case let .text(text):
                            SwiftUI.Text(verbatim: text).textSelection(.enabled).id(ExactText(text: text))
                        }
                    }
                }
                .clipContainer()
                .padding(.top, 8)
            }
        }
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .clipContainer()
    }
}

private enum ListBlock: LayoutValueKey {
    static let defaultValue = false
}

// The children wrapper is ordinary block flow. Inline children share the
// current line, while each block gets the available width on its own line.
private struct ListChildrenLayout: Layout {
    private func plan(width: CGFloat?, views: Subviews) -> (size: CGSize, frames: [CGRect]) {
        var frames: [CGRect] = []
        var x: CGFloat = 0, y: CGFloat = 0, lineHeight: CGFloat = 0, widest: CGFloat = 0
        var line: [CGRect] = []
        func finishLine() {
            frames.append(contentsOf: line.map { $0.offsetBy(dx: 0, dy: (lineHeight - $0.height) / 2) })
            line.removeAll(keepingCapacity: true)
            widest = max(widest, x)
            y += lineHeight
            x = 0
            lineHeight = 0
        }
        for view in views {
            let block = view[ListBlock.self]
            let ideal = view.sizeThatFits(.unspecified)
            if block || x > 0 && x + ideal.width > (width ?? .infinity) { finishLine() }
            let w = block ? width : min(ideal.width, width ?? ideal.width)
            let size = view.sizeThatFits(ProposedViewSize(width: w, height: nil))
            line.append(CGRect(origin: CGPoint(x: x, y: y), size: size))
            x += size.width
            lineHeight = max(lineHeight, size.height)
            if block { finishLine() }
        }
        finishLine()
        return (CGSize(width: width ?? widest, height: y), frames)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        plan(width: proposal.width.flatMap { $0.isFinite ? layoutPoints($0) : nil }, views: subviews).size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (view, frame) in zip(subviews, plan(width: bounds.width, views: subviews).frames) {
            view.place(at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY),
                       anchor: .topLeading, proposal: ProposedViewSize(frame.size))
        }
    }
}

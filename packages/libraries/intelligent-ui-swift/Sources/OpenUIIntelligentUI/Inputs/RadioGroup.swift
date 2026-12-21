// RadioGroup: upstream's lib/RadioGroup over components/RadioGroup (radioGroup.styles.ts). One
// group, three renderings, under one label (the field label, required asterisk) and one error:
//   list  — react-components' RadioItem: a 17-point ring (muted; chosen, ink with an ink dot) 9
//           points before its label (16, line height 22) and muted description (14/21), 2 apart;
//   pills — capsules at least 42 tall (9 by 16 padding, a hairline border, 15/22), wrapping 8
//           apart; the chosen one is ink with on-ink text;
//   cards — react-components' OptionCards: a grid of cards at least 200 wide, 8 apart (14 by 16
//           padding, the 14 radius, a border); the chosen card has a 2-point ink ring on the
//           pressed wash; the title 15/22 at 560 and the description 14/21 muted.
import OpenUI
import SwiftUI

enum OIURadioVariant: String, OpenUIChoice {
    case list, pills, cards
}

/// pills for short choices; cards for choices that need a description line.
@OpenUIName("RadioGroup")
@OpenUIComponent
struct OIURadioGroup: View {
    @OpenUIBinding var value: String
    var options: [OIUChoiceOption]
    var label: String?
    var variant: OIURadioVariant?
    var rules: OIURules?
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.openUIFormName) private var formName
    @Environment(\.intelligentTheme) private var theme
    @State private var generatedName = OIUFieldName.generated()

    var body: some View {
        let name = OIUFieldName.resolve(statementId: statementId, label: label, generated: generatedName)
        let items = options.map(\.item)
        OpenUIFormField(name, value: $value, rules: rules?.openUIRules) { field in
            VStack(alignment: .leading, spacing: 10) {
                if let label, !label.isEmpty {
                    OIUFieldLabel(text: label, required: rules.marksRequired(inForm: formName != nil))
                }
                let pick: (String) -> Void = { next in if field.enabled { field.value = next } }
                Group {
                    switch variant ?? .list {
                    case .list: RadioList(items: items, chosen: field.value, pick: pick)
                    case .pills: RadioPills(items: items, chosen: field.value, pick: pick)
                    case .cards: RadioCards(items: items, chosen: field.value, pick: pick)
                    }
                }
                .disabled(!field.enabled)
                OIUFieldError(error: field.error)
            }
            .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .contain)
            .accessibilityLabel(Text(verbatim: label ?? ""))
        }
    }
}

private struct RadioList: View {
    let items: [OIUOptionItem]
    let chosen: String
    let pick: (String) -> Void
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            ForEach(items.indices, id: \.self) { index in
                let item = items[index]
                let selected = item.value == chosen
                let described = item.description?.isEmpty == false
                Button {
                    pick(item.value)
                } label: {
                    HStack(alignment: described ? .top : .center, spacing: 9) {
                        RadioRing(selected: selected, theme: theme)
                            .padding(.top, described ? 2.5 : 0)
                        VStack(alignment: .leading, spacing: 0) {
                            Text(verbatim: item.label)
                                .font(OIUFieldBox.font)
                                .tracking(-0.16)
                                .oiuLineHeight(22, size: 16)
                                .foregroundStyle(theme.ink.color)
                            if let description = item.description, described {
                                Text(verbatim: description)
                                    .font(.system(size: 14))
                                    .oiuLineHeight(21, size: 14)
                                    .foregroundStyle(theme.muted.color)
                            }
                        }
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(minHeight: 28)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(verbatim: item.label))
                .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }
    }
}

/// react-components' radio: a 1-point ring (muted; ink when chosen) and, chosen, an ink dot of
/// half its width; a hover wash inside an unchosen ring.
private struct RadioRing: View {
    let selected: Bool
    let theme: IntelligentTheme
    @State private var hovered = false

    var body: some View {
        ZStack {
            Circle().fill((selected ? theme.ink : hovered ? theme.hover : .transparent).color)
                .padding(17 * 4 / 16)
            Circle().strokeBorder((selected ? theme.ink : theme.muted).color, lineWidth: 1)
        }
        .frame(width: 17, height: 17)
        .onHover { hovered = $0 }
        .accessibilityHidden(true)
    }
}

private struct RadioPills: View {
    let items: [OIUOptionItem]
    let chosen: String
    let pick: (String) -> Void
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        OIUWrapLayout(spacing: theme.controlGap) {
            ForEach(items.indices, id: \.self) { index in
                RadioPill(item: items[index], selected: items[index].value == chosen) { pick(items[index].value) }
            }
        }
    }
}

private struct RadioPill: View {
    let item: OIUOptionItem
    let selected: Bool
    let pick: () -> Void
    @Environment(\.intelligentTheme) private var theme
    @State private var hovered = false

    var body: some View {
        Button(action: pick) {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: item.label)
                    .font(.system(size: 15))
                    .oiuLineHeight(22, size: 15)
                    .foregroundStyle((selected ? theme.onInk : theme.ink).color)
                if let description = item.description, !description.isEmpty {
                    Text(verbatim: description)
                        .font(.system(size: 14))
                        .oiuLineHeight(21, size: 14)
                        .foregroundStyle(theme.muted.color)
                }
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.vertical, 9)
            .padding(.horizontal, 16)
            .frame(minHeight: 42)
            .background((selected ? theme.ink : hovered ? theme.hover : .transparent).color, in: Capsule(style: .circular))
            .overlay { Capsule(style: .circular).strokeBorder((selected ? theme.ink : theme.border).color, lineWidth: 1) }
            .contentShape(.interaction, Capsule(style: .circular))
            .animation(.easeOut(duration: 0.15), value: selected)
        }
        .buttonStyle(.plain)
        .onHover { hovered = $0 }
        .accessibilityLabel(Text(verbatim: item.label))
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

private struct RadioCards: View {
    let items: [OIUOptionItem]
    let chosen: String
    let pick: (String) -> Void
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 200), spacing: theme.controlGap, alignment: .top)],
                  alignment: .leading, spacing: theme.controlGap) {
            ForEach(items.indices, id: \.self) { index in
                RadioCard(item: items[index], selected: items[index].value == chosen) { pick(items[index].value) }
            }
        }
    }
}

private struct RadioCard: View {
    let item: OIUOptionItem
    let selected: Bool
    let pick: () -> Void
    @Environment(\.intelligentTheme) private var theme
    @State private var hovered = false

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: theme.radiusXl, style: .circular)
        Button(action: pick) {
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: item.label)
                    .font(layoutFont(size: 15, weight: 560))
                    .oiuLineHeight(22, size: 15)
                    .foregroundStyle(theme.ink.color)
                if let description = item.description, !description.isEmpty {
                    Text(verbatim: description)
                        .font(.system(size: 14))
                        .oiuLineHeight(21, size: 14)
                        .foregroundStyle(theme.muted.color)
                }
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.vertical, 14)
            .padding(.horizontal, 16)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background((selected ? theme.pressed : hovered ? theme.hover : .transparent).color, in: shape)
            .overlay { shape.strokeBorder((selected ? theme.ink : theme.border).color, lineWidth: selected ? 2 : 1) }
            .contentShape(.interaction, shape)
        }
        .buttonStyle(.plain)
        .onHover { hovered = $0 }
        .accessibilityLabel(Text(verbatim: item.label))
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

/// Items in rows that wrap, `spacing` apart both ways (CSS `flex-wrap: wrap` with a gap).
struct OIUWrapLayout: Layout {
    var spacing: CGFloat

    private func rows(_ width: CGFloat, _ subviews: Subviews) -> [[(Int, CGSize)]] {
        var rows: [[(Int, CGSize)]] = [[]]
        var x: CGFloat = 0
        for (index, view) in subviews.enumerated() {
            let size = view.sizeThatFits(ProposedViewSize(width: width, height: nil))
            if x > 0 && x + size.width > width {
                rows.append([])
                x = 0
            }
            rows[rows.count - 1].append((index, size))
            x += size.width + spacing
        }
        return rows
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        let rows = rows(width, subviews)
        let widest = rows.map { row in row.map(\.1.width).reduce(0, +) + spacing * CGFloat(max(0, row.count - 1)) }.max() ?? 0
        let height = rows.map { $0.map(\.1.height).max() ?? 0 }.reduce(0, +) + spacing * CGFloat(max(0, rows.count - 1))
        return CGSize(width: width.isFinite ? width : widest, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in rows(bounds.width, subviews) {
            var x = bounds.minX
            let height = row.map(\.1.height).max() ?? 0
            for (index, size) in row {
                subviews[index].place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
            y += height + spacing
        }
    }
}

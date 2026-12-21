// List: upstream's lib/List over components/List. Rows of a marker lane and
// a body: dots, numbers in ink circles, step chips (one or two letters or
// digits), or custom markers (a time, an emoji) in a wide lane. A timeline
// rings its markers and joins them with a line.
import OpenUI
import SwiftUI

/// A List's marker.
enum OIUListMarker: String, OpenUIChoice {
    case bullet, number, none
}

/// One item of a List: words, or a ListItem.
@OpenUIModel
enum OIUListEntry {
    case text(String)
    case item(OIUListItem)
}

/// timeline joins the markers with a line.
@OpenUIName("List")
@OpenUIComponent
struct OIUList: View {
    var items: [OIUListEntry]
    var marker: OIUListMarker?
    var timeline: Bool?
    @Environment(\.richListTitle) private var inheritedRich
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.intelligentViewport) private var viewport
    @Environment(\.layoutFontSize) private var em

    private static func isStep(_ custom: String) -> Bool {
        (1...2).contains(custom.utf8.count) && custom.utf8.allSatisfy {
            ASCII.isDigit($0) || (UInt8(ascii: "A")...UInt8(ascii: "Z")).contains($0)
                || (UInt8(ascii: "a")...UInt8(ascii: "z")).contains($0)
        }
    }

    private var isTimeline: Bool { timeline == true }
    private var numbered: Bool { marker == .number }
    private var unmarked: Bool { marker == OIUListMarker.none }

    private var ring: some View {
        Circle().fill(theme.canvas.color)
            .overlay { Circle().strokeBorder(theme.ink.color, lineWidth: 2) }
            .frame(width: 9, height: 9)
    }

    @ViewBuilder private func markerView(_ custom: String, number: Int, wide: Bool, lane: CGFloat,
                                         compact: Bool) -> some View {
        if Self.isStep(custom) {
            SwiftUI.Text(verbatim: custom).font(Font(textPlatformFont(size: 12, weight: 560, tabular: true)))
                .padding(.horizontal, 5)
                .frame(minWidth: 20, minHeight: 20).foregroundStyle(theme.onInk.color).background(theme.ink.color, in: Capsule())
                .frame(width: numbered ? 24 : nil, height: numbered ? 24 : nil)
                .background(numbered ? theme.ink.color : Color.clear, in: Circle())
        } else if !custom.isEmpty {
            // Selectable, so its bytes are its identity. Step chips are ASCII
            // letters and digits, which have one spelling.
            SwiftUI.Text(verbatim: custom).font(Font(textPlatformFont(size: 13, weight: 400, tabular: true)))
                .foregroundStyle(theme.muted.color)
                .id(ExactText(text: custom))
                .frame(width: lane, alignment: .leading)
                .overlay(alignment: .topLeading) {
                    if isTimeline && wide { ring.offset(x: lane + (compact ? 6 : 4), y: 7) }
                }
        } else if numbered {
            SwiftUI.Text(verbatim: String(number)).font(Font(textPlatformFont(size: 13, weight: 400, tabular: true)))
                .foregroundStyle(theme.onInk.color).frame(width: 24, height: 24).background(theme.ink.color, in: Circle())
        } else if !unmarked {
            if isTimeline { ring } else { Circle().fill(theme.faint.color).frame(width: 5, height: 5) }
        }
    }

    var body: some View {
        let listItems = items.map { entry -> OIUListItem? in
            if case let .item(item) = entry { item } else { nil }
        }
        let markers = listItems.compactMap { $0?.marker }
        let wide = markers.contains { $0.utf16.count > 2 }
        let chips = markers.contains(where: Self.isStep)
        let compact = viewport.map { $0.width <= 640 } ?? false
        let stack = unmarked && !wide && !chips
        let dots = !wide && !chips && !unmarked && !numbered && !isTimeline
        let lane: CGFloat = wide ? (compact ? 64 : 76) : dots ? 14 : 24
        let gap: CGFloat = wide ? (compact ? 20 : isTimeline ? 24 : 16) : dots ? 8 : 12
        VStack(alignment: .leading, spacing: isTimeline ? 0 : 10) {
            ForEach(items.indices, id: \.self) { index in
                let child = listItems[index]
                let custom = child?.marker ?? ""
                let rich = child?.isRich == true
                let last = index == items.count - 1
                let layout = stack ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
                    : AnyLayout(HStackLayout(alignment: .top, spacing: gap))
                layout {
                    if !custom.isEmpty || !unmarked {
                        markerView(custom, number: index + 1, wide: wide, lane: lane, compact: compact)
                            .frame(width: lane, alignment: wide && !Self.isStep(custom) ? .leading : .center)
                            .frame(minHeight: em * 1.55).selectableOnceComplete().accessibilityHidden(custom.isEmpty)
                    }
                    Group {
                        switch items[index] {
                        case let .item(item):
                            item.environment(\.richListTitle, rich || inheritedRich)
                        case let .text(text):
                            StyledWords(words: InlineText.parse(text), metrics: TextMetrics(em), color: theme.ink)
                        }
                    }
                    // In a two-column grid a display:none marker leaves the
                    // body as the first cell, including when another row sets a wide lane.
                    .frame(width: !stack && unmarked && custom.isEmpty ? lane : nil, alignment: .leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.bottom, isTimeline ? (last ? 0 : 18) : rich ? 4 : 0)
                .background(alignment: .leading) {
                    if isTimeline && !last && (!unmarked || wide) {
                        Rectangle().fill(theme.borderStrong.color).frame(width: 1)
                            .padding(.top, 1.7 * em).padding(.bottom, 0.15 * em)
                            .offset(x: wide ? lane + (compact ? 10 : 8) - 1 : 11.5)
                    }
                }
            }
        }
        .clipContainer()
    }
}

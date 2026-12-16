// Popover: upstream's lib/Popover over components/Popover. The trigger is a
// button; pressing it opens a small non-modal panel anchored to it. SwiftUI
// presents the panel (a popover window on the Mac, a popover on iOS too,
// never a sheet), which supplies the pointer, the shadow, screen-edge
// placement and closing on a press outside. Escape closes it, and tabbing
// past its first or last control closes it and returns focus to the trigger.
import OpenUI
import SwiftUI

/// Shows content in a small panel when the trigger is clicked: a definition, a source, details behind an [Icon("info", "sm")]. The trigger is text or an Icon, never a Button: it is a button already.
@OpenUIName("Popover")
@OpenUIComponent
struct OIUPopover: View {
    var trigger: OIUSlot
    var content: OIUSlot
    @State private var open = false
    @State private var hover = false
    @FocusState private var triggerFocused: Bool
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.intelligentViewport) private var viewport

    var body: some View {
        let slot = PopoverSlot(trigger, allowsLinks: false, plain: true)
        let words = slot.words
        let label = words.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Show details" : words
        Button {
            open.toggle()
        } label: {
            HStack(spacing: 4) {
                slot.allowsHitTesting(false)
            }
            .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity, alignment: .leading)
            .clipControl()
        }
        .buttonStyle(.plain)
        .focused($triggerFocused)
        .intelligentForegroundStyle(hover ? theme.muted : nil)
        .onHover { hover = $0 }
        .accessibilityLabel(Text(verbatim: label))
        .popover(isPresented: $open, attachmentAnchor: .rect(.bounds), arrowEdge: .top) {
            PopoverPanel(content: PopoverSlot(content, allowsLinks: true, plain: false), label: label,
                         limit: min(280, max(1, (viewport?.width ?? 304) - 24))) {
                open = false
                triggerFocused = true
            }
        }
    }
}

/// A slot's content: inline-formatted text, or its components in order.
struct PopoverSlot: View {
    let inlineItems: [AttributedString]?
    let children: [LayoutChild]
    /// The trigger: an IconButton in it draws as its icon.
    let plain: Bool

    /// `plain`: the trigger, which is a button already, so a control in it
    /// shows what it says instead (upstream's `plainTrigger`).
    @MainActor init(_ value: OIUSlot, allowsLinks: Bool, plain: Bool) {
        self.plain = plain
        switch value {
        case let .text(string):
            inlineItems = Self.inline(string, allowsLinks: allowsLinks)
            children = []
        case let .nodes(nodes):
            inlineItems = nil
            children = LayoutChild.items(plain ? nodes.flatMap(Self.plainTrigger) : nodes)
        }
    }

    /// Upstream's INTERACTIVE components, which would draw a control inside
    /// the trigger's own button (less the two this library leaves out).
    private static let interactive: Set<String> = {
        let types: [any OpenUIComponentType.Type] = [
            OIUButton.self, OIUIconButton.self, OIULink.self, OIUPressable.self, OIUCheckbox.self, OIUInput.self,
            OIUTextArea.self, OIUSelect.self, OIUSlider.self, OIURadioGroup.self, OIUSegmentedControl.self,
            OIUDatePicker.self, OIUForm.self, OIUTimer.self, OIUFlashcard.self, OIUCarousel.self, OIUPopover.self,
        ]
        return Set(types.map { $0.openUIComponentName })
    }()

    /// A trigger child as upstream's `plainTrigger` draws it: as itself, or for an interactive
    /// one, what it says instead: a Link its text, a Button its label, an IconButton its icon (kept
    /// here and drawn as a small Icon), a Pressable its contents, any other control its label, or
    /// nothing. Carousel, Popover, Form and SegmentedControl have no label: nothing.
    ///
    /// Only the trigger's own children (and a Pressable's) are rewritten: the runtime gives a
    /// component no way to replace a grandchild (a Button in a Row in the trigger), which
    /// upstream's walk also rewrites.
    @MainActor private static func plainTrigger(_ node: OIUNode) -> [OIUNode] {
        guard case let .child(child) = node.entry, interactive.contains(child.typeName) else { return [node] }
        switch child {
        case OIULink.self:
            return child.component(OIULink.self).map { [.entry(.scalar(.string($0.text)))] } ?? []
        case OIUIconButton.self:
            return [node]
        case OIUPressable.self:
            return (child.component(OIUPressable.self)?.children ?? []).flatMap(plainTrigger)
        default:
            return child.controlLabel.map { [.entry(.scalar(.string($0)))] } ?? []
        }
    }

    /// The text the trigger shows, for its accessibility label.
    @MainActor var words: String {
        if let inlineItems { return inlineItems.map { String($0.characters) }.joined() }
        var parts: [String] = []
        var pending = children.reversed() as [LayoutChild]
        while let next = pending.popLast() {
            switch next.content {
            case let .text(text): parts.append(text)
            case let .child(child):
                if let words = child.words { parts.append(words) }
                // The containers' text.
                pending.append(contentsOf: child.layoutChildren.reversed())
            }
        }
        return parts.joined(separator: " ")
    }

    var body: some View {
        if let inlineItems {
            ForEach(inlineItems.indices, id: \.self) { index in
                let item = inlineItems[index]
                if let first = item.characters.firstIndex(where: { $0 != " " }),
                   let last = item.characters.lastIndex(where: { $0 != " " }) {
                    Text(AttributedString(item[first...last]))
                }
            }
        } else {
            ForEach(children) { item in
                if plain, let icon = item.child?.component(OIUIconButton.self) {
                    // upstream's `Icon(name: its icon, size: "sm")`.
                    OIUIcon(name: icon.icon, size: .sm)
                } else {
                    item.draw()
                }
            }
        }
    }

    /// A string slot's flex items, read as a Text reads the same string (upstream's `renderSlot`
    /// calls the same `inline()`): adjacent text is one item, and each formatted span or link at
    /// the top level is its own.
    static func inline(_ string: String, allowsLinks: Bool) -> [AttributedString] {
        var items: [AttributedString] = []
        var text = ""
        var element = AttributedString()
        var open: [(intent: InlinePresentationIntent, link: URL?)] = []
        func flushText() {
            guard !text.isEmpty else { return }
            items.append(AttributedString(collapsed(text)))
            text = ""
        }
        _ = InlineText.parse(string) { event in
            switch event {
            case let .text(words):
                guard let span = open.last else { text += words; return }
                var words = collapsed(words)
                // One space where two parts of the element meet at whitespace.
                if words.first == " ", element.characters.last == " " { words.removeFirst() }
                var part = AttributedString(words)
                if !span.intent.isEmpty { part.inlinePresentationIntent = span.intent }
                part.link = span.link
                element.append(part)
            case let .open(intent, target):
                if open.isEmpty { flushText() }
                let link = allowsLinks ? target.flatMap(webURL) ?? open.last?.link : nil
                open.append((open.last?.intent.union(intent) ?? intent, link))
            case .close:
                open.removeLast()
                guard open.isEmpty else { return }
                items.append(element)
                element = AttributedString()
            }
        }
        flushText()
        return items
    }

    /// CSS's collapsed whitespace: each run of spaces, tabs and line breaks is one space.
    private static func collapsed(_ text: String) -> String {
        text.replacing(#/[ \t\r\n\u{c}]+/#.matchingSemantics(.unicodeScalar), with: " ")
    }
}

// Size to the content's ideal width, allowing long text to wrap at the
// viewport limit. A maxWidth frame alone would also expand a one-word panel.
private struct PanelWidth: Layout {
    let limit: CGFloat
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard let panel = subviews.first else { return .zero }
        let width = min(limit, panel.sizeThatFits(.unspecified).width)
        return CGSize(width: width, height: panel.sizeThatFits(.init(width: width, height: nil)).height)
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        subviews.first?.place(at: bounds.origin, anchor: .topLeading, proposal: .init(bounds.size))
    }
}

/// The open panel: upstream's `font: 440 14px/1.5`, 12 by 14 padding, the
/// lg radius, a border and the canvas, as a column with an 8-point gap.
private struct PopoverPanel: View {
    private static let font = layoutFont(size: 14, weight: 440)
    let content: PopoverSlot
    let label: String
    let limit: CGFloat
    let close: () -> Void
    @Environment(\.colorScheme) private var colorScheme
    private enum Boundary { case first, last }
    @FocusState private var focused: Boundary?
    @State private var entered = false

    /// A focus stop before and after the content: focus reaching the last
    /// one (Tab past the last control), or coming back to the first after
    /// entering (Shift-Tab past the first control), leaves the panel.
    private func boundary(_ edge: Boundary) -> some View {
        SwiftUI.Color.clear.frame(width: 1, height: 1)
            .focusable(true, interactions: .edit).focusEffectDisabled()
            .focused($focused, equals: edge)
            .accessibilityHidden(true)
            .padding(edge == .first ? .bottom : .top, -1)
    }

    var body: some View {
        let theme = IntelligentTheme.forScheme(colorScheme)
        PanelWidth(limit: limit) {
            VStack(alignment: .leading, spacing: 0) {
                boundary(.first)
                VStack(alignment: .leading, spacing: 8) {
                    content
                }
                boundary(.last)
            }
            .font(Self.font).layoutLineHeight(21, size: 14)
            .environment(\.layoutFontSize, 14)
            .intelligentForegroundStyle(theme.ink)
            .padding(.horizontal, 14).padding(.vertical, 12)
        }
        // Upstream portals the panel to the theme root, outside the trigger's colour scopes.
        .environment(\.intelligentInk, nil)
        .environment(\.cardTypography, nil)
        .environment(\.inOpeningRow, false)
        .environment(\.layoutSlot, nil)
        .clipContainer(to: RoundedRectangle(cornerRadius: theme.radiusLg))
        .overlay { RoundedRectangle(cornerRadius: theme.radiusLg).strokeBorder(theme.border.color).allowsHitTesting(false) }
        .presentationCompactAdaptation(.popover)
        .presentationCornerRadius(theme.radiusLg)
        .presentationBackground { theme.panelBackground(colorScheme) }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: label))
        .defaultFocus($focused, .first)
        .onAppear { focused = .first }
        .onChange(of: focused) { _, new in
            if new == .last || new == .first && entered { close() }
            if new == .first { entered = true }
        }
        .onKeyPress(.escape) {
            close()
            return .handled
        }
    }
}

extension IntelligentTheme {
    /// What an open panel (Popover, Select's menu, DatePicker's calendar) stands on: the canvas,
    /// lifted a step in dark mode, where a canvas panel would merge with the page and the cards
    /// behind it. In light mode the system's shadow sets it off.
    @ViewBuilder func panelBackground(_ scheme: ColorScheme) -> some View {
        ZStack {
            canvas.color
            if scheme == .dark { surfaceStrong.color }
        }
    }
}

/// The arrow edge that opens a field's panel under it. macOS names the anchor's edge the panel
/// leaves from. On iOS a fixed edge keeps the panel on that side however little room there is
/// (a field near the bottom got a panel a few rows tall), so nil lets the system place it where
/// it fits.
enum OIUPanelEdge {
    #if os(iOS)
    static let below: Edge? = nil
    #else
    static let below = Edge.bottom
    #endif
}

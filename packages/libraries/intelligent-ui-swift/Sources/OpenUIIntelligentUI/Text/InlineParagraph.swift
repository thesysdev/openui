// A Text whose list holds components: upstream renders each component in a
// TextInline span (`display: inline-flex`, 1px side margins) inside the
// paragraph, so the words and the components wrap together. Core Text
// breaks the whole paragraph into lines with a slot the width of each
// component; the words draw as selectable text fragments at the positions
// it chose, and each component sits centred on its line.
// CoreText has not marked CTFont Sendable; a CTFont is immutable, and the
// layout reads the paragraph's fonts off the main actor.
@preconcurrency import CoreText
import OpenUI
import os
import SwiftUI

/// One item of a Text's list: words, or a component.
struct InlinePart: Identifiable {
    enum Content {
        case text(String)
        case child(OpenUIChild)
    }

    let id: Int
    let content: Content

    /// The list's items, as upstream's `str(part)` gives each scalar.
    @MainActor static func parts(_ nodes: [OIUNode]) -> [InlinePart] {
        // Keyed by position, as upstream's `key={i}`.
        nodes.map(\.entry).enumerated().map { key, entry in
            switch entry {
            case let .child(child): InlinePart(id: key, content: .child(child))
            case let .scalar(value): InlinePart(id: key, content: .text(value.displayString))
            }
        }
    }

    var isChild: Bool { if case .child = content { true } else { false } }
    var child: OpenUIChild? { if case let .child(child) = content { child } else { nil } }
    var string: String { if case let .text(text) = content { text } else { "" } }
}

// Each component occupies one object-replacement character in the attributed
// paragraph. Core Text breaks and reorders the whole line, including its slots.
private enum InlineSlot: AttributedStringKey {
    static let name = "OpenUIIntelligentUI.InlineSlot"
    typealias Value = Int
}

private final class InlineContent: Sendable {
    let words: AttributedString
    let fonts: [(range: NSRange, font: CTFont)]
    let tracking: CGFloat
    let slots: [(offset: Int, child: Int)]
    let children: [InlinePart]
    let lineHeight: CGFloat
    let limit: Int?
    let alignment: TextAlignment
    let direction: LayoutDirection

    @MainActor init(_ parts: [InlinePart], style: WordStyle, limit: Int?, alignment: TextAlignment,
                    direction: LayoutDirection) {
        self.limit = limit
        self.alignment = alignment
        self.direction = direction
        var joined = AttributedString()
        var children: [InlinePart] = []
        for part in parts {
            if part.isChild {
                var slot = AttributedString("\u{fffc}")
                slot[InlineSlot.self] = children.count
                joined.append(slot)
                children.append(part)
            } else {
                joined.append(InlineText.parse(part.string))
            }
        }
        let words = InlineText.whitespace(joined, preserveLines: true)
        var slots: [(Int, Int)] = []
        var fonts: [(NSRange, CTFont)] = []
        var offset = 0
        for run in words.runs {
            if let child = run[InlineSlot.self] { slots.append((offset, child)) }
            let length = String(words[run.range].characters).utf16.count
            fonts.append((NSRange(location: offset, length: length), style.ctFont(for: run.inlinePresentationIntent ?? [])))
            offset += length
        }
        self.fonts = fonts
        tracking = style.metrics.tracking
        self.words = words
        self.children = children
        self.slots = slots
        lineHeight = style.metrics.height ?? style.metrics.size * 1.6
    }

    private static func delegate(width: CGFloat) -> CTRunDelegate? {
        var callbacks = CTRunDelegateCallbacks(version: kCTRunDelegateCurrentVersion,
            dealloc: { Unmanaged<NSNumber>.fromOpaque($0).release() },
            getAscent: { _ in 0 }, getDescent: { _ in 0 },
            getWidth: { CGFloat(Unmanaged<NSNumber>.fromOpaque($0).takeUnretainedValue().doubleValue) })
        let pointer = Unmanaged.passRetained(NSNumber(value: Double(width))).toOpaque()
        let delegate = CTRunDelegateCreate(&callbacks, pointer)
        if delegate == nil { Unmanaged<NSNumber>.fromOpaque(pointer).release() }
        return delegate
    }

    struct Fragment {
        let range: NSRange
        var rect: CGRect
    }

    struct Plan {
        var size: CGSize = .zero
        var text: [Fragment] = []
        var children: [Int: CGRect] = [:]
    }

    private static let childKey = NSAttributedString.Key(InlineSlot.name)
    private static let segmentKey = NSAttributedString.Key("OpenUIIntelligentUI.ProseSegment")

    private func attributed(sizes: [Int: CGSize]) -> NSAttributedString {
        let plain = String(words.characters)
        let source = NSMutableAttributedString(string: plain)
        let all = NSRange(location: 0, length: source.length)
        var writing: CTWritingDirection = direction == .rightToLeft ? .rightToLeft : .leftToRight
        let paragraph = withUnsafeBytes(of: &writing) { bytes in
            var setting = CTParagraphStyleSetting(spec: .baseWritingDirection, valueSize: bytes.count,
                                                  value: bytes.baseAddress!)
            return CTParagraphStyleCreate(&setting, 1)
        }
        source.addAttribute(NSAttributedString.Key(kCTParagraphStyleAttributeName as String), value: paragraph, range: all)
        source.addAttribute(NSAttributedString.Key(kCTKernAttributeName as String), value: tracking, range: all)
        for (range, font) in fonts {
            source.addAttribute(NSAttributedString.Key(kCTFontAttributeName as String), value: font, range: range)
        }
        var segmentStart = 0
        for (offset, child) in slots {
            source.addAttribute(Self.segmentKey, value: segmentStart,
                                range: NSRange(location: segmentStart, length: offset - segmentStart))
            segmentStart = offset + 1
            let range = NSRange(location: offset, length: 1)
            if let delegate = Self.delegate(width: sizes[child]?.width ?? 0) {
                source.addAttribute(NSAttributedString.Key(kCTRunDelegateAttributeName as String), value: delegate, range: range)
            }
            source.addAttribute(Self.childKey, value: child, range: range)
        }
        source.addAttribute(Self.segmentKey, value: segmentStart,
                            range: NSRange(location: segmentStart, length: source.length - segmentStart))
        return source
    }

    private struct Memo {
        let width: CGFloat?
        let sizes: [Int: CGSize]
        let plan: Plan
    }

    /// The last plan, by its width and the components' sizes: the layout and the drawn
    /// fragments ask for the same one. SwiftUI calls a Layout off the main actor, hence the lock.
    private let memo = OSAllocatedUnfairLock<Memo?>(initialState: nil)

    func plan(width: CGFloat?, sizes: [Int: CGSize]) -> Plan {
        if let memo = memo.withLock({ $0 }), memo.width == width, memo.sizes == sizes { return memo.plan }
        let plan = makePlan(width: width, sizes: sizes)
        memo.withLock { $0 = Memo(width: width, sizes: sizes, plan: plan) }
        return plan
    }

    private func makePlan(width: CGFloat?, sizes: [Int: CGSize]) -> Plan {
        let source = attributed(sizes: sizes)
        let typesetter = CTTypesetterCreateWithAttributedString(source)
        let maximum = width ?? layoutPoints(.infinity)
        var result = Plan()
        var start = 0, lineCount = 0
        while start < source.length && lineCount < (limit ?? .max) {
            let suggested = CTTypesetterSuggestLineBreak(typesetter, start, maximum)
            let count = suggested > 0 ? suggested : (source.string as NSString).rangeOfComposedCharacterSequence(at: start).length
            let line = CTTypesetterCreateLine(typesetter, CFRange(location: start, length: count))
            let extent = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil) - CTLineGetTrailingWhitespaceWidth(line))
            let extra = max(0, (width ?? extent) - extent)
            let atRight = (alignment == .trailing) != (direction == .rightToLeft)
            var x: CGFloat = alignment == .center ? extra / 2 : atRight ? extra : 0
            let y = result.size.height
            var height = lineHeight
            var rowChildren: [(Int, CGRect)] = []
            var rowText: [Fragment] = []
            var fragment: Fragment?
            var previousSegment: Int?
            // Core Text returns runs in visual order. Keep contiguous prose
            // together for selection, styled links, and bidirectional shaping.
            for run in CTLineGetGlyphRuns(line) as? [CTRun] ?? [] {
                let advance = CGFloat(CTRunGetTypographicBounds(run, CFRange(), nil, nil, nil))
                let range = CTRunGetStringRange(run)
                let rect = CGRect(x: x, y: y, width: advance, height: lineHeight)
                let attributes = CTRunGetAttributes(run) as NSDictionary
                if let child = attributes[Self.childKey] as? Int {
                    let size = sizes[child] ?? .zero
                    if let fragment { rowText.append(fragment) }
                    fragment = nil
                    height = max(height, size.height)
                    rowChildren.append((child, CGRect(origin: rect.origin, size: size)))
                } else {
                    let chars = NSRange(location: range.location, length: range.length)
                    let segment = attributes[Self.segmentKey] as? Int
                    if let previous = fragment, segment == previousSegment {
                        fragment = Fragment(range: NSUnionRange(previous.range, chars), rect: previous.rect.union(rect))
                    } else {
                        if let fragment { rowText.append(fragment) }
                        fragment = Fragment(range: chars, rect: rect)
                    }
                    previousSegment = segment
                }
                x += advance
            }
            if let fragment { rowText.append(fragment) }
            for var text in rowText {
                text.rect.origin.y += (height - lineHeight) / 2
                result.text.append(text)
            }
            for (child, frame) in rowChildren {
                result.children[child] = frame.offsetBy(dx: 0, dy: (height - frame.height) / 2)
            }
            result.size.height += height
            result.size.width = max(result.size.width, extent)
            start += count
            lineCount += 1
        }
        if let width { result.size.width = width }
        return result
    }
}

private struct InlineBounds: PreferenceKey {
    static let defaultValue: [Int: Anchor<CGRect>] = [:]
    static func reduce(value: inout [Int: Anchor<CGRect>], nextValue: () -> [Int: Anchor<CGRect>]) {
        value.merge(nextValue(), uniquingKeysWith: { _, latest in latest })
    }
}

struct InlineParagraph: View {
    let parts: [InlinePart]
    let style: WordStyle
    let limit: Int?
    @Environment(\.multilineTextAlignment) private var alignment
    @Environment(\.layoutDirection) private var direction

    var body: some View {
        let content = InlineContent(parts, style: style, limit: limit, alignment: alignment, direction: direction)
        InlineLayout(content: content) {
            ForEach(Array(content.children.enumerated()), id: \.element.id) { index, part in
                if let child = part.child {
                    child
                        .environment(\.layoutDirection, direction)
                        .padding(.horizontal, 1)
                        .anchorPreference(key: InlineBounds.self, value: .bounds) { [index: $0] }
                }
            }
        }
        .backgroundPreferenceValue(InlineBounds.self) { anchors in
            // This closure runs again whenever the program around the paragraph lays out (each
            // streamed chunk); InlineFragments skips its body unless the plan's inputs changed.
            GeometryReader { geometry in
                InlineFragments(content: content, style: style, direction: direction, width: geometry.size.width,
                                sizes: anchors.mapValues { geometry[$0].size })
                    .equatable()
            }
        }
        .clipContainer()
        // Core Text supplies physical positions for both writing directions.
        .environment(\.layoutDirection, .leftToRight)
    }
}

/// The paragraph's words, drawn as selectable fragments where the plan puts them.
private struct InlineFragments: View, Equatable {
    let content: InlineContent
    let style: WordStyle
    let direction: LayoutDirection
    let width: CGFloat
    let sizes: [Int: CGSize]

    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.content === rhs.content && lhs.style == rhs.style && lhs.direction == rhs.direction
            && lhs.width == rhs.width && lhs.sizes == rhs.sizes
    }

    var body: some View {
        let plan = content.plan(width: width, sizes: sizes)
        // One container: as loose siblings of an equatable view the fragments are centred on the
        // widest one, and each offset then starts from the wrong place.
        ZStack(alignment: .topLeading) {
            ForEach(plan.text, id: \.range.location) { fragment in
                if let range = Range(fragment.range, in: content.words) {
                    let words = content.words[range]
                    let end = words.characters.last?.isNewline == true
                        ? words.characters.index(before: words.endIndex) : words.endIndex
                    StyledWords(AttributedString(words[..<end]), style: style, preserveLines: nil)
                        .environment(\.layoutDirection, direction)
                        .fixedSize()
                        .frame(width: fragment.rect.width, height: fragment.rect.height, alignment: .leading)
                        .clipContainer()
                        .offset(x: fragment.rect.minX, y: fragment.rect.minY)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

private struct InlineLayout: Layout {
    var content: InlineContent

    struct Cache {
        var content: InlineContent?
        var width: CGFloat?
        var plan: InlineContent.Plan?
        var sizes: [Int: CGSize] = [:]
    }

    func makeCache(subviews: Subviews) -> Cache { Cache() }

    private func measure(_ width: CGFloat?, _ views: Subviews, _ cache: inout Cache) -> InlineContent.Plan {
        if content === cache.content, width == cache.width, let plan = cache.plan { return plan }
        var sizes: [Int: CGSize] = [:]
        for (index, view) in views.enumerated() {
            let ideal = view.sizeThatFits(.unspecified)
            if let width, ideal.width > width {
                sizes[index] = view.sizeThatFits(ProposedViewSize(width: width, height: nil))
            } else {
                sizes[index] = ideal
            }
        }
        let plan = content.plan(width: width, sizes: sizes)
        cache = Cache(content: content, width: width, plan: plan, sizes: sizes)
        return plan
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) -> CGSize {
        measure(proposal.width.flatMap { $0.isFinite ? $0 : nil }, subviews, &cache).size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) {
        let plan = measure(bounds.width, subviews, &cache)
        for (i, view) in subviews.enumerated() {
            let rect = plan.children[i] ?? CGRect(origin: CGPoint(x: 0, y: bounds.height), size: cache.sizes[i] ?? .zero)
            view.place(at: CGPoint(x: bounds.minX + rect.minX, y: bounds.minY + rect.minY),
                       anchor: .topLeading, proposal: ProposedViewSize(rect.size))
        }
    }
}

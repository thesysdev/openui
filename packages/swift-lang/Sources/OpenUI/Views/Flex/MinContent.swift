import SwiftUI
#if canImport(UIKit)
import UIKit
#else
import AppKit
#endif

/// The convention: a proposed width of exactly zero asks a view for its CSS min-content width.
/// `OpenUIFlowLayout` asks it of the items of a row it must shrink (and of growing items, which never go
/// below it); `OpenUIColumnLayout` and `OpenUIFlowLayout` answer it with their children's min-content widths,
/// and padding and frames pass a zero proposal through, so the question composes down to text.
///
/// CSS min-content for text. SwiftUI text would answer a zero width with a word broken into
/// letters, so text answers that one question with its longest unbreakable word instead (or, for
/// text that never wraps, its whole width). Every other proposal passes through unchanged, so text
/// laid out at a real width is untouched.
struct MinContentWidth: Layout {
    enum Rule {
        case longestWord(text: String, size: CGFloat, heavy: Bool)
        /// Text that does not wrap (a tag in a TagBlock): its natural width.
        case natural
    }

    let rule: Rule

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard let subview = subviews.first else { return .zero }
        guard proposal.width == 0 else { return subview.sizeThatFits(proposal) }
        switch rule {
        case .longestWord(let text, let size, let heavy):
            let width = Words.longest(text, size: size, heavy: heavy)
            return CGSize(width: width, height: subview.sizeThatFits(ProposedViewSize(width: width, height: nil)).height)
        case .natural:
            return subview.sizeThatFits(.unspecified)
        }
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        subviews.first?.place(at: bounds.origin, anchor: .topLeading,
                              proposal: ProposedViewSize(width: bounds.width, height: proposal.height))
    }
}

extension View {
    /// Floors the view's min-content width at the widest word of `text` at `size` points, as a
    /// browser does (a shrinking flex row never squeezes a word). For text views of components.
    public func openUIWordMinWidth(_ text: String, size: CGFloat, heavy: Bool = false) -> some View {
        MinContentWidth(rule: .longestWord(text: text, size: size, heavy: heavy)) { self }
    }

    /// Answers the zero-width (min-content) question with the view's natural width: a shrinking
    /// flex row never squeezes it (a tag, a button label).
    public func openUINaturalMinWidth() -> some View {
        MinContentWidth(rule: .natural) { self }
    }
}

/// Widths of words in the system font.
enum Words {
    /// The widest piece of `text` that CSS will not break: words split at spaces and after
    /// hyphens; CJK characters break anywhere. Markdown markers are ignored. Heavy text is
    /// measured bold (markdown's `**`), a little wider than the semibold headings.
    static func longest(_ text: String, size: CGFloat, heavy: Bool) -> CGFloat {
        // Stacks ask a row's text for its min-content width on every layout pass (SwiftUI probes
        // flexibility with zero-width proposals), so measured answers are kept, bounded in bytes.
        let key = Key(text: text, size: OpenUIMetrics.scaled(size), heavy: heavy)
        if let width = memo.withLock({ $0.widths[key] }) { return width }
        let width = measure(text, size: key.size, heavy: heavy)
        memo.withLock { $0.store(key, width) }
        return width
    }

    private static func measure(_ text: String, size: CGFloat, heavy: Bool) -> CGFloat {
        #if canImport(UIKit)
        let font = UIFont.systemFont(ofSize: size, weight: heavy ? .bold : .regular)
        #else
        let font = NSFont.systemFont(ofSize: size, weight: heavy ? .bold : .regular)
        #endif
        let widest = pieces(text).map { ($0 as NSString).size(withAttributes: [.font: font]).width }.max() ?? 0
        // A little slack so laying the word out at this width never breaks it.
        return widest > 0 ? (widest + 1).rounded(.up) : 0
    }

    struct Key: Hashable {
        let text: String
        let size: CGFloat
        let heavy: Bool
    }

    /// Measured widths, at most `maxBytes` of text: when full it starts over (no stale entries:
    /// a width depends only on its key).
    struct Memo {
        static let maxBytes = 1 << 20
        var widths: [Key: CGFloat] = [:]
        var bytes = 0

        mutating func store(_ key: Key, _ width: CGFloat) {
            let cost = key.text.utf8.count + 32
            guard cost <= Self.maxBytes / 4 else { return }
            if bytes + cost > Self.maxBytes {
                widths.removeAll(keepingCapacity: true)
                bytes = 0
            }
            widths[key] = width
            bytes += cost
        }
    }

    /// Layout methods are not main-actor isolated, so the memo has its own lock.
    static let memo = Locked(Memo())

    static func pieces(_ text: String) -> [String] {
        var out: [String] = []
        var current = ""
        func end() {
            if !current.isEmpty { out.append(current) }
            current = ""
        }
        // A markdown link shows its label, not its target.
        let shown = text.replacing(/\[([^\]]*)\]\([^)]*\)/) { String($0.output.1) }
        for ch in shown where !"*_`".contains(ch) {
            if ch.isWhitespace {
                end()
            } else if isCJK(ch) {
                end()
                out.append(String(ch))
            } else {
                current.append(ch)
                if ch == "-" { end() }
            }
        }
        end()
        return out
    }

    private static func isCJK(_ ch: Character) -> Bool {
        guard let v = ch.unicodeScalars.first?.value else { return false }
        return (0x3000...0x9FFF).contains(v) || (0xAC00...0xD7AF).contains(v) || (0xF900...0xFAFF).contains(v)
    }
}

/// A value behind a lock (the package targets iOS 17, before `Synchronization.Mutex`).
final class Locked<Value>: @unchecked Sendable {
    private let lock = NSLock()
    private var value: Value

    init(_ value: Value) { self.value = value }

    func withLock<R>(_ body: (inout Value) -> R) -> R {
        lock.lock()
        defer { lock.unlock() }
        return body(&value)
    }
}

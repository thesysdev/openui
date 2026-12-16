// Preformatted source in the monospaced system font, in a horizontal scroll
// view with native text selection: Code's body (13/1.6, 14 by 16 padding) and
// a Math block (1.12em, the font's own line height, 4 points above and below,
// centred when it fits). Tabs draw at eight-column stops and carriage returns
// draw nothing, as a browser's `<pre>` shows them; copying with the Copy
// button gives the source's own bytes (CodePasteboard).
import CoreText
import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// The font and spacing a source viewport lays out with. Code uses the
/// defaults; Math passes its own.
struct SourceMetrics: Equatable {
    var fontSize: CGFloat = 13
    /// nil uses the font's natural line height.
    var lineHeight: CGFloat? = 20.8
    var inset = CGPoint(x: 16, y: 14)
    var centered = false
}

struct CodeBody: View {
    let source: String
    var metrics = SourceMetrics()
    let ink: ThemeColor
    @State private var viewport: CGFloat = 0

    /// The rows as a `<pre>` draws them: carriage returns removed, tabs
    /// expanded to the next eight-column stop, no row after a final newline.
    static func display(_ source: String) -> String {
        // Most source has no tab or carriage return: then only a final newline goes.
        if !source.utf8.contains(where: { $0 == UInt8(ascii: "\t") || $0 == UInt8(ascii: "\r") }) {
            return source.utf8.last == UInt8(ascii: "\n") ? String(source.dropLast()) : source
        }
        var out = ""
        var column = 0
        for character in source {
            switch character {
            case "\r": continue
            case "\n", "\r\n":
                out.append("\n")
                column = 0
            case "\t":
                let spaces = 8 - column % 8
                out.append(String(repeating: " ", count: spaces))
                column += spaces
            default:
                out.append(character)
                column += 1
            }
        }
        if out.hasSuffix("\n") { out.removeLast() }
        return out
    }

    /// Rows per drawn block. A streamed answer changes only its last block, so the blocks
    /// before it keep their laid out, selectable text instead of laying out the whole source
    /// again on every chunk.
    static let blockRows = 16

    /// `display` cut into blocks of `blockRows` rows (the last may be shorter or empty).
    static func blocks(_ display: String) -> [Substring] {
        var result: [Substring] = []
        let utf8 = display.utf8
        var start = utf8.startIndex
        var rows = 0
        var index = utf8.startIndex
        while index < utf8.endIndex {
            if utf8[index] == 10 {
                rows += 1
                if rows == blockRows {
                    result.append(display[start..<index])
                    start = utf8.index(after: index)
                    rows = 0
                }
            }
            index = utf8.index(after: index)
        }
        result.append(display[start..<utf8.endIndex])
        return result
    }

    var body: some View {
        let size = metrics.fontSize.isFinite && metrics.fontSize > 0 ? metrics.fontSize : 13
        let font = textPlatformFont(size: size, weight: 400, mono: true)
        let lineHeight = metrics.lineHeight.flatMap { $0.isFinite && $0 > 0 ? $0 : nil }
            ?? naturalLineHeight(of: font).rounded(.up)
        let display = Self.display(source)
        let blocks = display.isEmpty ? [] : Self.blocks(display)
        OIUScrollView(.horizontal) {
            Group {
                if blocks.isEmpty {
                    Color.clear.frame(width: 0, height: 0)
                } else {
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(blocks.indices, id: \.self) { index in
                            // An empty last block is the empty row after a newline.
                            let text = blocks[index].isEmpty ? " " : String(blocks[index])
                            SwiftUI.Text(verbatim: text)
                                .font(Font(font))
                                .foregroundStyle(ink.color)
                                .textCase(nil)
                                .textLineHeight(lineHeight, font: font)
                                .fixedSize()
                                .selectableOnceComplete()
                                // Recreate the native text view when the bytes change, even to
                                // an equivalent spelling.
                                .id(ExactText(text: text))
                        }
                    }
                }
            }
            .padding(.horizontal, metrics.inset.x)
            .padding(.vertical, metrics.inset.y)
            .frame(minWidth: metrics.centered ? viewport : nil, alignment: .center)
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width in
            // Only a centred viewport reads its width.
            if metrics.centered { viewport = width }
        }
    }
}

/// Writes text to the general pasteboard: what Code's Copy button does.
/// Returns whether the pasteboard took it.
struct CodePasteboard: Sendable {
    let write: @MainActor @Sendable (String) -> Bool

    static let general = CodePasteboard { text in
        #if canImport(UIKit)
        UIPasteboard.general.string = text
        return UIPasteboard.general.string == text
        #else
        let board = NSPasteboard.general
        board.clearContents()
        return board.setString(text, forType: .string)
        #endif
    }
}

extension EnvironmentValues {
    /// The pasteboard Code's Copy writes to (tests record the writes).
    @Entry var codePasteboard = CodePasteboard.general
    /// The clock the copy feedback's 1.5 s reset sleeps on.
    @Entry var codeFeedbackClock: any Clock<Duration> = ContinuousClock()
}

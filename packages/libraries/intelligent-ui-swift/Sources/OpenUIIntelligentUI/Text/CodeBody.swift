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

    var body: some View {
        let size = metrics.fontSize.isFinite && metrics.fontSize > 0 ? metrics.fontSize : 13
        let font = textPlatformFont(size: size, weight: 400, mono: true)
        let lineHeight = metrics.lineHeight.flatMap { $0.isFinite && $0 > 0 ? $0 : nil }
            ?? naturalLineHeight(of: font).rounded(.up)
        let display = Self.display(source)
        ScrollView(.horizontal) {
            Group {
                if display.isEmpty {
                    Color.clear.frame(width: 0, height: 0)
                } else {
                    SwiftUI.Text(verbatim: display)
                        .font(Font(font))
                        .foregroundStyle(ink.color)
                        .textCase(nil)
                        .textLineHeight(lineHeight, font: font)
                        .fixedSize()
                        .textSelection(.enabled)
                        // Recreate the native text view when the bytes change, even to
                        // an equivalent spelling.
                        .id(ExactText(text: source))
                }
            }
            .padding(.horizontal, metrics.inset.x)
            .padding(.vertical, metrics.inset.y)
            .frame(minWidth: metrics.centered ? viewport : nil, alignment: .center)
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { viewport = $0 }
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

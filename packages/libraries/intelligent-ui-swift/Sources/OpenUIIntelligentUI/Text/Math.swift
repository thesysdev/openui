// Math: upstream's lib/Math over components/Math. Upstream draws the TeX with
// KaTeX; this library draws the literal source (CONFORMANCE #185) in the
// monospaced system font at 1.12em. Inline, it is one selectable text in the
// paragraph's ink; as a block, a centred source viewport (CodeBody) with 4
// points above and below.
import OpenUI
import SwiftUI

/// LaTeX formula, e.g. Math("E = mc^2"); inline true to sit in a Text list.
@OpenUIName("Math")
@OpenUIComponent
struct OIUMath: View {
    var tex: String
    var inline: Bool?
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.paragraphType) private var paragraph
    @Environment(\.layoutFontSize) private var fontSize

    var body: some View {
        let em = paragraph?.metrics.size ?? fontSize
        let ink = paragraph?.color ?? theme.ink
        if inline == true {
            SwiftUI.Text(verbatim: tex)
                .font(Font(textPlatformFont(size: em * 1.12, weight: 400, mono: true)))
                .foregroundStyle(ink.color)
                .selectableOnceComplete()
                .textCase(nil)
                // Recreate the native selection view whenever its bytes change.
                .id(ExactText(text: tex))
                .frame(height: tex.isEmpty ? 0 : nil)
                .fixedSize(horizontal: false, vertical: true)
        } else {
            CodeBody(source: tex,
                     metrics: SourceMetrics(fontSize: em * 1.12, lineHeight: nil, inset: CGPoint(x: 0, y: 4), centered: true),
                     ink: ink)
        }
    }
}

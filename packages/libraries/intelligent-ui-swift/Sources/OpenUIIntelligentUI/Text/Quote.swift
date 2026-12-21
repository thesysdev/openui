// Quote: upstream's lib/Quote over components/Quote: the text at 16/1.6 and
// an optional muted 13-point cite, on the surface with a 3-point ink rule at
// the start and rounded end corners.
import OpenUI
import SwiftUI

/// A quotation or a callout with a side rule; cite names the source.
@OpenUIName("Quote")
@OpenUIComponent
struct OIUQuote: View {
    var text: String
    var cite: String?
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            StyledWords(words: InlineText.parse(text), metrics: TextMetrics(16, 1.6), color: theme.ink, strong: 700)
            if let cite, !cite.isEmpty {
                StyledWords(words: InlineText.parse(cite), metrics: TextMetrics(13), color: theme.muted, strong: 700)
            }
        }
        // No clip: the words wrap within the width (a clip is a compositing pass per quote).
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 14).padding(.leading, 19).padding(.trailing, 16)
        .background(theme.surface.color, in: UnevenRoundedRectangle(bottomTrailingRadius: 12, topTrailingRadius: 12))
        .overlay(alignment: .leading) { Rectangle().fill(theme.ink.color).frame(width: 3).allowsHitTesting(false) }
    }
}

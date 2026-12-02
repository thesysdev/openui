// Badge: upstream's lib/Badge over components/Badge: a pill (13/18 at weight
// 560, 3 by 10 padding, at least 26 tall) in a tone's ink and soft fill,
// with an optional leading Lucide glyph. Its label stays on one line and,
// unlike upstream's, is not selectable (a selectable text view per badge costs
// every streamed chunk).
import OpenUI
import SwiftUI

/// A Badge's tone.
enum OIUBadgeColor: String, OpenUIChoice {
    case neutral, info, success, warning, danger, purple, pink
}

/// Pill tag; icon is an optional leading lucide name.
@OpenUIName("Badge")
@OpenUIComponent
struct OIUBadge: View {
    var text: String
    var color: OIUBadgeColor?
    var icon: String?
    @Environment(\.intelligentTheme) private var theme

    private var tone: (ink: ThemeColor, fill: ThemeColor) {
        switch color {
        case .info: (theme.info, theme.infoSoft)
        case .success: (theme.badgeSuccess, theme.badgeSuccessSoft)
        case .warning: (theme.badgeWarning, theme.badgeWarningSoft)
        case .danger: (theme.badgeDanger, theme.badgeDangerSoft)
        case .purple: (theme.badgePurple, theme.badgePurpleSoft)
        case .pink: (theme.badgePink, theme.badgePinkSoft)
        case .neutral, nil: (theme.ink, theme.badgeNeutralSoft)
        }
    }

    var body: some View {
        let tone = tone
        // Plain, unselectable text: a selectable text view costs every later streamed chunk
        // (about 9 µs per label on an M-series Mac), and a tag's words are not worth selecting.
        let font = textPlatformFont(size: 13, weight: 560)
        let words = String(InlineText.whitespace(AttributedString(text), preserveLines: false).characters)
        let label = SwiftUI.Text(verbatim: words)
            .font(Font(font))
            .tracking(-0.13)
            .foregroundStyle(tone.ink.color)
            .lineLimit(1)
            .textLineHeight(18, font: font)
            .id(ExactText(text: words))
            .frame(height: words.isEmpty ? 0 : nil)
        // No clip to the capsule: the label is one padded, truncated line inside it, and a clip
        // (with its compositing group) on every badge costs each chunk of a long answer.
        Group {
            if let glyph = LucideDrawing(name: icon, tint: tone.ink.color) {
                HStack(spacing: 5) {
                    glyph.frame(width: 14, height: 14).padding(.leading, -2)
                    label
                }
            } else {
                label
            }
        }
        .intelligentForegroundStyle(tone.ink)
        .padding(EdgeInsets(top: 3, leading: 10, bottom: 3, trailing: 10))
        .frame(minHeight: 26)
        .background(tone.fill.color, in: Capsule())
    }
}

// Badge: upstream's lib/Badge over components/Badge: a pill (13/18 at weight
// 560, 3 by 10 padding, at least 26 tall) in a tone's ink and soft fill,
// with an optional leading Lucide glyph. Its label stays on one line.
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
        let label = StyledWords(words: AttributedString(text),
                                metrics: TextMetrics(13, 18 / 13, weight: 560, tracking: -0.13), color: tone.ink)
            .lineLimit(1)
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

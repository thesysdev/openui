// Icon: upstream's lib/Icon over components/Icon. A span of the icon's side
// that holds a Lucide glyph (LucideGlyph.swift); a blank name leaves it empty.
import OpenUI
import SwiftUI

/// An Icon's size word.
enum OIUIconSize: String, OpenUIChoice {
    case sm, md, lg, xl
}

/// Lucide icon by name, e.g. "map-pin".
@OpenUIName("Icon")
@OpenUIComponent
struct OIUIcon: View {
    var name: String
    var size: OIUIconSize?
    var color: OIUColor?
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.intelligentForeground) private var foreground

    /// Upstream's ICON_SIZE: 14, 18 (md, the default), 24 or 32 points.
    static func side(_ size: OIUIconSize?) -> CGFloat {
        switch size {
        case .sm: 14
        case .lg: 24
        case .xl: 32
        case .md, nil: 18
        }
    }

    /// Its colour prop, else the inherited text colour (CSS `currentColor`).
    private var tint: ThemeColor {
        if case let .color(color)? = ColorValue.foreground(color).flatMap(theme.paint) { return color }
        return foreground ?? theme.ink
    }

    var body: some View {
        let side = Self.side(size)
        // LucideDrawing is hidden from accessibility and takes no hits; a blank name keeps the
        // empty square.
        ZStack {
            LucideDrawing(name: name, tint: tint.color)
        }
        .frame(width: side, height: side)
    }
}

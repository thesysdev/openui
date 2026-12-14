// Card: upstream's lib/Card.
import OpenUI
import SwiftUI

/// A Card's look.
enum OIUCardVariant: String, OpenUIChoice {
    case outline, soft
}

/// Panel with a border; soft is a filled panel for summaries.
@OpenUIName("Card")
@OpenUIComponent
struct OIUCard: View {
    var children: [OIUNode]
    var variant: OIUCardVariant?
    var gap: Double?
    var padding: Double?

    var body: some View {
        LayoutContainer(props: PanelProps(kind: .card, children: children, gap: gap, padding: padding,
                                          soft: variant == .soft))
    }
}

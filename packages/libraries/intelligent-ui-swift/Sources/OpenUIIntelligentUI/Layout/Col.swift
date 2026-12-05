// Col: upstream's lib/Col.
import OpenUI
import SwiftUI

/// Vertical layout. Without gap it spaces blocks like an article.
@OpenUIName("Col")
@OpenUIComponent
struct OIUCol: View {
    var children: [OIUNode]
    var gap: Double?
    var align: OIUAlign?

    var body: some View {
        LayoutContainer(props: PanelProps(kind: .col, children: children, gap: gap, align: align))
    }
}

// Row: upstream's lib/Row.
import OpenUI
import SwiftUI

/// Horizontal layout; items are vertically centered.
@OpenUIName("Row")
@OpenUIComponent
struct OIURow: View {
    var children: [OIUNode]
    var gap: Double?
    var align: OIUAlign?
    var justify: OIUJustify?
    var wrap: Bool?

    var body: some View {
        LayoutContainer(props: PanelProps(kind: .row, children: children, row: true, gap: gap, align: align,
                                          justify: justify, wrap: wrap == true))
    }
}

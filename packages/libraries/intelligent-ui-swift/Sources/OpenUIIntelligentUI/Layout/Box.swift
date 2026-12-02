// Box: upstream's lib/Box. Its wrapper forwards every layout prop.
import OpenUI
import SwiftUI

/// The direction of a Box.
enum OIUDirection: String, OpenUIChoice {
    case row, col
}

/// Flex container, a column by default. radius also clips the content.
@OpenUIName("Box")
@OpenUIComponent
struct OIUBox: View {
    var children: [OIUNode]?
    var direction: OIUDirection?
    var gap: Double?
    var padding: Double?
    var background: OIUColor?
    var radius: OIURadius?
    var border: Bool?
    var width: OIULength?
    var height: OIULength?
    var flex: Double?
    var align: OIUAlign?
    var justify: OIUJustify?
    var wrap: Bool?

    var body: some View {
        LayoutContainer(props: PanelProps(
            kind: .box, children: children ?? [], row: direction == .row, gap: gap, padding: padding,
            background: background, radius: radius, border: border == true, width: width, height: height,
            align: align, justify: justify, wrap: wrap == true))
    }
}

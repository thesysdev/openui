// The Intelligent UI library: upstream's @openuidev/intelligent-ui-library as the model sees it.
// Root `Col`, the components and groups in upstream's order (lib/library.ts, lib/defineComponents.ts).
import OpenUI
import SwiftUI

public enum IntelligentUI {
    /// Layout: upstream's lib/{Col,Row,Box,Grid,Card,Carousel,Popover,Divider,Spacer}.
    static var layout: [any OpenUIComponentType.Type] { [
        OIUCol.self, OIURow.self, OIUBox.self, OIUGrid.self, OIUCard.self, OIUCarousel.self, OIUPopover.self,
        OIUDivider.self, OIUSpacer.self,
    ] }

    /// The library: register it with `.openUILibrary(IntelligentUI.library)`, or `extend` it with
    /// your own components.
    public static let library = OpenUILibrary(
        root: OIUCol.self,
        components: layout,
        componentGroups: [
            OpenUIGroup("Layout", layout, notes: [
                #"- gap and padding count 4px steps. Length is px or a CSS length like "50%". Radius is "sm", "md", "lg", "xl", "full" or px."#,
                #"- Color is "ink", "muted", "faint", "surface", "info", "success", "warning", "danger", "purple", "pink", "chart1" to "chart6", or a CSS color. As a background, status colors are soft tints."#,
            ]),
        ])
}

/// One child entry: a component the model wrote, or text.
struct OIUEntryView: View {
    let entry: OpenUIEntry
    var body: some View {
        switch entry {
        case .child(let child): child
        case .scalar(let value): SwiftUI.Text(value.displayString)
        }
    }
}

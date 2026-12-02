// The Intelligent UI library: upstream's @openuidev/intelligent-ui-library as the model sees it.
// Root `Col`, the components and groups in upstream's order (lib/library.ts, lib/defineComponents.ts).
import OpenUI
import SwiftUI

public enum IntelligentUI {
    /// The library: register it with `.openUILibrary(IntelligentUI.library)`, or `extend` it with
    /// your own components.
    public static let library = OpenUILibrary(
        root: OIUCol.self,
        components: [OIUCol.self, OIUDivider.self, OIUSpacer.self],
        componentGroups: [
            OpenUIGroup("Layout", [OIUCol.self, OIUDivider.self, OIUSpacer.self], notes: [
                #"- gap and padding count 4px steps. Length is px or a CSS length like "50%". Radius is "sm", "md", "lg", "xl", "full" or px."#,
                #"- Color is "ink", "muted", "faint", "surface", "info", "success", "warning", "danger", "purple", "pink", "chart1" to "chart6", or a CSS color. As a background, status colors are soft tints."#,
            ]),
        ])
}

/// Vertical layout. Without gap it spaces blocks like an article.
@OpenUIName("Col")
@OpenUIComponent
struct OIUCol: View {
    var children: [OIUNode]
    var gap: Double?
    var align: OIUAlign?

    var body: some View {
        VStack(alignment: .leading) {
            ForEach(Array(children.enumerated()), id: \.offset) { _, node in
                switch node {
                case .entry(let entry): OIUEntryView(entry: entry)
                }
            }
        }
    }
}

/// A thin horizontal rule between blocks.
@OpenUIName("Divider")
@OpenUIComponent
struct OIUDivider: View {
    var body: some View { SwiftUI.Divider() }
}

/// Fills the free space in a Row.
@OpenUIName("Spacer")
@OpenUIComponent
struct OIUSpacer: View {
    var body: some View { SwiftUI.Spacer() }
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

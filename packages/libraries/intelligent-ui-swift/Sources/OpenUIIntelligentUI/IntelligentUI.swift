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

    /// Text: upstream's lib/{Title,Text,Caption,Label,Badge,Link,List,ListItem,Markdown,Quote,Code,Math}.
    static var text: [any OpenUIComponentType.Type] { [
        OIUTitle.self, OIUText.self, OIUCaption.self, OIULabel.self, OIUBadge.self, OIULink.self, OIUList.self,
        OIUListItem.self, OIUMarkdown.self, OIUQuote.self, OIUCode.self, OIUMath.self,
    ] }

    /// Media and data: upstream's lib/{Image,Icon,Table,Chart,YouTube}.
    /// TODO(Image, Table, Chart, YouTube): the rest of the group.
    static var mediaAndData: [any OpenUIComponentType.Type] { [
        OIUIcon.self,
    ] }

    /// The library: register it with `.openUILibrary(IntelligentUI.library)`, or `extend` it with
    /// your own components.
    public static let library = OpenUILibrary(
        root: OIUCol.self,
        components: layout + text + mediaAndData,
        componentGroups: [
            OpenUIGroup("Layout", layout, notes: [
                #"- gap and padding count 4px steps. Length is px or a CSS length like "50%". Radius is "sm", "md", "lg", "xl", "full" or px."#,
                #"- Color is "ink", "muted", "faint", "surface", "info", "success", "warning", "danger", "purple", "pink", "chart1" to "chart6", or a CSS color. As a background, status colors are soft tints."#,
            ]),
            OpenUIGroup("Text", text),
            OpenUIGroup("Media and data", mediaAndData),
        ],
        functions: functions)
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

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

    /// Inputs: upstream's lib/{Button,IconButton,Pressable,Input,TextArea,Select,SegmentedControl,
    /// Slider,Checkbox,RadioGroup,DatePicker,Timer,Form}.
    static var inputs: [any OpenUIComponentType.Type] { [
        OIUButton.self, OIUIconButton.self, OIUPressable.self, OIUInput.self, OIUTextArea.self, OIUSelect.self,
        OIUSegmentedControl.self, OIUSlider.self, OIUCheckbox.self, OIURadioGroup.self, OIUDatePicker.self,
        OIUTimer.self, OIUForm.self,
    ] }

    /// Media and data: upstream's lib/{Image,Icon,Table,Chart}. Upstream's YouTube is left out
    /// (README, Differences from upstream).
    static var mediaAndData: [any OpenUIComponentType.Type] { [
        OIUImage.self, OIUIcon.self, OIUTable.self, OIUChart.self,
    ] }

    /// Play: upstream's lib/{Flashcard,Celebration}.
    static var play: [any OpenUIComponentType.Type] { [
        OIUFlashcard.self, OIUCelebration.self,
    ] }

    /// Drawing: upstream's lib/Svg (Svg, the shapes, then G, in its declaration order). Upstream's
    /// HtmlView is left out (README, Differences from upstream).
    static var drawing: [any OpenUIComponentType.Type] { [
        OIUSvg.self, OIUCircle.self, OIUEllipse.self, OIURect.self, OIULine.self, OIUPath.self, OIUPolyline.self,
        OIUPolygon.self, OIUSvgText.self, OIUG.self,
    ] }

    /// The Drawing group lists G right after Svg (upstream's lib/library.ts).
    static var drawingGroup: [any OpenUIComponentType.Type] { [
        OIUSvg.self, OIUG.self, OIUCircle.self, OIUEllipse.self, OIURect.self, OIULine.self, OIUPath.self,
        OIUPolyline.self, OIUPolygon.self, OIUSvgText.self,
    ] }

    /// The library: register it with `.openUILibrary(IntelligentUI.library)`, or `extend` it with
    /// your own components.
    public static let library = OpenUILibrary(
        root: OIUCol.self,
        components: layout + text + inputs + mediaAndData + play + drawing,
        componentGroups: [
            OpenUIGroup("Layout", layout, notes: [
                #"- gap and padding count 4px steps. Length is px or a CSS length like "50%". Radius is "sm", "md", "lg", "xl", "full" or px."#,
                #"- Color is "ink", "muted", "faint", "surface", "info", "success", "warning", "danger", "purple", "pink", "chart1" to "chart6", or a CSS color. As a background, status colors are soft tints."#,
            ]),
            OpenUIGroup("Text", text),
            OpenUIGroup("Inputs", inputs, notes: [
                "- An input's first argument is its value, usually a $variable that other statements read.",
                #"- Every input either changes something shown on the page, or sits in a Form whose submit Button sends a short first-person @ToAssistant ("Help me choose a bike"); the form values go with it. No dead inputs."#,
                #"- In a Form, a field's last argument rules is checked before the form sends, and an error shows under the field. Rules is {required?, min?, max?, minLength?, maxLength?, email?, url?, numeric?, pattern?}: Input($email, "Email", "text", null, {required: true, email: true})."#,
            ]),
            OpenUIGroup("Media and data", mediaAndData),
            OpenUIGroup("Play", play),
            OpenUIGroup("Drawing", drawingGroup),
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

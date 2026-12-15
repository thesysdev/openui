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
    static func inputs(_ app: AppComponents) -> [any OpenUIComponentType.Type] { [
        OIUButton.self, OIUIconButton.self, OIUPressable.self, app.input, app.textArea, app.select,
        OIUSegmentedControl.self, app.slider, OIUCheckbox.self, OIURadioGroup.self, app.datePicker,
        app.timer, app.form,
    ] }

    /// Media and data: upstream's lib/{Image,Icon,Table,Chart}. Upstream's YouTube is left out
    /// (README, Differences from the TypeScript library).
    static var mediaAndData: [any OpenUIComponentType.Type] { [
        OIUImage.self, OIUIcon.self, OIUTable.self, OIUChart.self,
    ] }

    /// Play: upstream's lib/{Flashcard,Celebration}.
    static func play(_ app: AppComponents) -> [any OpenUIComponentType.Type] { [
        app.flashcard, app.celebration,
    ] }

    /// Drawing: upstream's lib/Svg (Svg, the shapes, then G, in its declaration order). Upstream's
    /// HtmlView is left out (README, Differences from the TypeScript library).
    static var drawing: [any OpenUIComponentType.Type] { [OIUSvg.self] + svgShapes + [OIUG.self] }

    /// The Drawing group lists G right after Svg (upstream's lib/library.ts).
    static var drawingGroup: [any OpenUIComponentType.Type] { [OIUSvg.self, OIUG.self] + svgShapes }

    /// The shapes an Svg or a G holds. The groups are computed, not stored: an array of component
    /// metatypes is not Sendable, as the runtime's OpenUIComponentType is not a SendableMetatype.
    private static var svgShapes: [any OpenUIComponentType.Type] { [
        OIUCircle.self, OIUEllipse.self, OIURect.self, OIULine.self, OIUPath.self, OIUPolyline.self,
        OIUPolygon.self, OIUSvgText.self,
    ] }

    static let layoutNotes = [
        #"- gap and padding count 4px steps. Length is px or a CSS length like "50%". Radius is "sm", "md", "lg", "xl", "full" or px."#,
        #"- Color is "ink", "muted", "faint", "surface", "info", "success", "warning", "danger", "purple", "pink", "chart1" to "chart6", or a CSS color. As a background, status colors are soft tints."#,
    ]

    /// The live components supplied by OpenUIIntelligentUIApp in the full library.
    @_spi(OpenUIIntelligentUIParts) public struct AppComponents {
        let input, textArea, select, slider, datePicker, timer, form, flashcard, celebration: any OpenUIComponentType.Type

        public init(input: any OpenUIComponentType.Type, textArea: any OpenUIComponentType.Type,
                    select: any OpenUIComponentType.Type, slider: any OpenUIComponentType.Type,
                    datePicker: any OpenUIComponentType.Type, timer: any OpenUIComponentType.Type,
                    form: any OpenUIComponentType.Type, flashcard: any OpenUIComponentType.Type,
                    celebration: any OpenUIComponentType.Type) {
            self.input = input
            self.textArea = textArea
            self.select = select
            self.slider = slider
            self.datePicker = datePicker
            self.timer = timer
            self.form = form
            self.flashcard = flashcard
            self.celebration = celebration
        }
    }

    @_spi(OpenUIIntelligentUIParts) public static func _library(_ app: AppComponents) -> OpenUILibrary {
        let inputs = inputs(app)
        let play = play(app)
        let groups = [
            OpenUIGroup("Layout", layout, notes: layoutNotes),
            OpenUIGroup("Text", text),
            OpenUIGroup("Inputs", inputs, notes: [
                "- An input's first argument is its value, usually a $variable that other statements read.",
                #"- Every input either changes something shown on the page, or sits in a Form whose submit Button sends a short first-person @ToAssistant ("Help me choose a bike"); the form values go with it. No dead inputs."#,
                #"- In a Form, a field's last argument rules is checked before the form sends, and an error shows under the field. Rules is {required?, min?, max?, minLength?, maxLength?, email?, url?, numeric?, pattern?}: Input($email, "Email", "text", null, {required: true, email: true})."#,
            ]),
            OpenUIGroup("Media and data", mediaAndData),
            OpenUIGroup("Play", play),
            OpenUIGroup("Drawing", drawingGroup),
        ]
        return OpenUILibrary(root: OIUCol.self,
                             components: layout + text + inputs + mediaAndData + play + drawing,
                             componentGroups: groups, functions: functions)
    }
}

import OpenUI

extension IntelligentUI {
    public static var sharedLayout: [any OpenUIComponentType.Type] { [
        OIUCol.self, OIURow.self, OIUBox.self, OIUGrid.self, OIUCard.self, OIUDivider.self, OIUSpacer.self,
    ] }

    public static var sharedText: [any OpenUIComponentType.Type] { [
        OIUTitle.self, OIUText.self, OIUCaption.self, OIULabel.self, OIUBadge.self, OIUList.self,
        OIUListItem.self, OIUMarkdown.self, OIUQuote.self,
    ] }

    public static var sharedInputs: [any OpenUIComponentType.Type] { [
        OIUButton.self, OIUIconButton.self, OIUPressable.self, OIUSegmentedControl.self, OIUCheckbox.self,
        OIURadioGroup.self,
    ] }

    public static var sharedMedia: [any OpenUIComponentType.Type] { [OIUIcon.self, OIUChart.self] }

    public static var sharedDrawing: [any OpenUIComponentType.Type] { drawingGroup }

    /// Components for both widgets and the main iOS app. They draw a complete first frame
    /// and deliver presses through `openUIPressDelivery`.
    /// Keep segmented controls, chart categories and legends small enough to fit. Widgets clip
    /// scrollable content and wide Markdown tables, and a legend's Show more button is inert.
    /// Inline links in Text, Markdown, ListItem and Quote cannot open in a widget.
    public static let sharedLibrary = OpenUILibrary(
        root: OIUCol.self,
        components: sharedLayout + sharedText + sharedInputs + sharedMedia + drawing,
        componentGroups: [
            OpenUIGroup("Layout", sharedLayout, notes: layoutNotes),
            OpenUIGroup("Text", sharedText),
            OpenUIGroup("Inputs", sharedInputs),
            OpenUIGroup("Media and data", sharedMedia),
            OpenUIGroup("Drawing", sharedDrawing),
        ],
        functions: functions)
}

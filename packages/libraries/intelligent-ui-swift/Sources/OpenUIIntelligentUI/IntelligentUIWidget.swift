import OpenUI

extension IntelligentUI {
    public static var widgetLayout: [any OpenUIComponentType.Type] { [
        OIUCol.self, OIURow.self, OIUBox.self, OIUGrid.self, OIUCard.self, OIUDivider.self, OIUSpacer.self,
    ] }

    public static var widgetText: [any OpenUIComponentType.Type] { [
        OIUTitle.self, OIUText.self, OIUCaption.self, OIULabel.self, OIUBadge.self, OIUList.self,
        OIUListItem.self, OIUMarkdown.self, OIUQuote.self,
    ] }

    public static var widgetInputs: [any OpenUIComponentType.Type] { [
        OIUButton.self, OIUIconButton.self, OIUPressable.self, OIUSegmentedControl.self, OIUCheckbox.self,
        OIURadioGroup.self,
    ] }

    public static var widgetMedia: [any OpenUIComponentType.Type] { [OIUIcon.self, OIUChart.self] }

    public static var widgetDrawing: [any OpenUIComponentType.Type] { drawingGroup }

    /// Components that draw a complete first frame and deliver presses through openUIPressDelivery.
    /// Keep segmented controls, chart categories and legends small enough to fit. Widgets clip
    /// scrollable content and wide Markdown tables, and a legend's Show more button is inert.
    /// Inline links in Text, Markdown, ListItem and Quote cannot open in a widget.
    public static let widgetLibrary = OpenUILibrary(
        root: OIUCol.self,
        components: widgetLayout + widgetText + widgetInputs + widgetMedia + drawing,
        componentGroups: [
            OpenUIGroup("Layout", widgetLayout, notes: layoutNotes),
            OpenUIGroup("Text", widgetText),
            OpenUIGroup("Inputs", widgetInputs),
            OpenUIGroup("Media and data", widgetMedia),
            OpenUIGroup("Drawing", widgetDrawing),
        ],
        functions: functions)
}

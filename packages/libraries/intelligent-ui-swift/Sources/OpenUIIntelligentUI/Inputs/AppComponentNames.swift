/// Components of OpenUIIntelligentUIApp that shared code knows only by name.
/// This exception to SourceRules' type comparisons avoids a dependency on the app module.
/// AppComponentNamesTests checks each name against its openUIComponentName.
@_spi(OpenUIIntelligentUIParts) public enum OIUAppComponentName {
    public static let input = "Input", textArea = "TextArea", select = "Select", slider = "Slider",
                      datePicker = "DatePicker", timer = "Timer", form = "Form", flashcard = "Flashcard",
                      celebration = "Celebration"
    static let interactive: Set<String> = [input, textArea, select, slider, datePicker, form, timer, flashcard]
    static let labelled: Set<String> = [input, textArea, select, slider, datePicker, timer]
}

import OpenUI
@_spi(OpenUIIntelligentUIParts) import OpenUIIntelligentUI

extension IntelligentUI {
    /// The library: register it with `.openUILibrary(IntelligentUI.library)`, or `extend` it with
    /// your own components.
    public static let library = _library(AppComponents(
        input: OIUInput.self, textArea: OIUTextArea.self, select: OIUSelect.self, slider: OIUSlider.self,
        datePicker: OIUDatePicker.self, timer: OIUTimer.self, form: OIUForm.self,
        flashcard: OIUFlashcard.self, celebration: OIUCelebration.self))
}

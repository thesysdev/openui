@_spi(OpenUIIntelligentUIParts) import OpenUIIntelligentUI
@testable import OpenUIIntelligentUIApp
import XCTest

final class AppComponentNamesTests: XCTestCase {
    func testSharedNamesMatchAppComponents() {
        XCTAssertEqual(OIUAppComponentName.input, OIUInput.openUIComponentName)
        XCTAssertEqual(OIUAppComponentName.textArea, OIUTextArea.openUIComponentName)
        XCTAssertEqual(OIUAppComponentName.select, OIUSelect.openUIComponentName)
        XCTAssertEqual(OIUAppComponentName.slider, OIUSlider.openUIComponentName)
        XCTAssertEqual(OIUAppComponentName.datePicker, OIUDatePicker.openUIComponentName)
        XCTAssertEqual(OIUAppComponentName.timer, OIUTimer.openUIComponentName)
        XCTAssertEqual(OIUAppComponentName.form, OIUForm.openUIComponentName)
        XCTAssertEqual(OIUAppComponentName.flashcard, OIUFlashcard.openUIComponentName)
        XCTAssertEqual(OIUAppComponentName.celebration, OIUCelebration.openUIComponentName)
    }

    func testWidgetLibraryKeepsOnlySnapshotComponentsInSpecOrder() {
        let excluded: Set<String> = [
            OIUAppComponentName.input, OIUAppComponentName.textArea, OIUAppComponentName.select,
            OIUAppComponentName.slider, OIUAppComponentName.datePicker, OIUAppComponentName.timer,
            OIUAppComponentName.form, OIUAppComponentName.flashcard, OIUAppComponentName.celebration,
            "Link", "Code", "Math", "Table", "Image", "Carousel", "Popover",
        ]
        let expected = IntelligentUI.library.componentNames.filter { !excluded.contains($0) }
        XCTAssertEqual(IntelligentUI.widgetLibrary.componentNames, expected)
    }
}

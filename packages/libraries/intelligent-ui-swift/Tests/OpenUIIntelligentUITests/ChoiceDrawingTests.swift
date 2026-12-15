// Select, SegmentedControl, Slider, Checkbox, RadioGroup and DatePicker drawn from OpenUI Lang
// programs and used: each writes its value (its binding, or its own field) and other statements
// update; inside a Form each one with rules is checked on submit and shows its error; and each
// draws upstream's look (the field look, the segment pill, the track, the box, the three radio
// variants).
#if os(macOS)
import AppKit
import OpenUI
import SwiftUI
import XCTest
@_spi(OpenUIIntelligentUIParts) @testable import OpenUIIntelligentUI
@testable import OpenUIIntelligentUIApp

@MainActor
final class ChoiceDrawingTests: XCTestCase {
    func testASelectOpensItsMenuAndAPickWritesTheValue() throws {
        _ = NSApplication.shared
        let drawn = Drawn("""
        $city = ""
        root = Col([Select($city, ["Paris", {value: "NYC", label: "New York"}], "City", "Pick one"), Text("city=" + $city)])
        """)
        XCTAssertTrue(drawn.screenText.contains("Pick one"), "the placeholder shows: \(drawn.screenText)")
        let select = try XCTUnwrap(drawn.placed("Select").first)
        XCTAssertEqual(select.height, 19.6 + 8 + 40, accuracy: 1, "a labelled field, 40 points tall")
        try drawn.focus("Select")
        drawn.settle(0.6)
        let panel = try XCTUnwrap(drawn.panels.first, "the menu opens")
        XCTAssertEqual(Set(try recognizedText(in: panel)), ["Paris", "New York"])
        try drawn.click(text: "New York", in: panel)
        drawn.settle(0.6)
        XCTAssertEqual(drawn.state["$city"], .string("NYC"))
        XCTAssertTrue(drawn.panels.isEmpty, "a pick closes the menu")
        XCTAssertTrue(drawn.screenText.contains { $0.contains("New York") }, "\(drawn.screenText)")
        XCTAssertTrue(drawn.screenText.contains("city=NYC"), "\(drawn.screenText)")
    }

    func testASegmentedControlWritesTheChosenValueAndRaisesItsPill() throws {
        let drawn = Drawn("""
        $mode = "day"
        root = Col([SegmentedControl($mode, ["day", "week", {value: "year", label: "Yearly"}]), Text("mode=" + $mode)])
        """)
        let control = try XCTUnwrap(drawn.placed("SegmentedControl").first)
        XCTAssertLessThan(control.width, 250, "the track hugs its options")
        try drawn.click(text: "Yearly")
        XCTAssertEqual(drawn.state["$mode"], .string("year"))
        XCTAssertTrue(drawn.screenText.contains("mode=year"))
        // The chosen pill is the canvas, the track the surface.
        let year = try drawn.textBox("Yearly")
        let pill = try drawn.pixel(year.midX, year.minY - 4), track = try drawn.pixel(control.minX + 20, control.minY + 2)
        XCTAssertGreaterThan(pill.r, track.r)
    }

    func testABlockSegmentedControlFillsItsColumn() throws {
        let drawn = Drawn("""
        root = Col([SegmentedControl("a", ["a", "b"], true)])
        """, width: 300)
        XCTAssertEqual(drawn.placed("SegmentedControl").first?.width, 300)
    }

    func testASliderShowsItsReadoutMarksAndAThumbThatFollowsItsValue() throws {
        let drawn = Drawn("""
        $volume = 50
        root = Col([Slider($volume, 0, 100, 10, "Volume", "%", [{value: 0, label: "Low"}, {value: 100, label: "High"}]), Button("Loud", @Set($volume, 80))])
        """, width: 300)
        let text = drawn.screenText
        XCTAssertTrue(text.contains("50%"), "\(text)")
        XCTAssertTrue(text.contains("Low") && text.contains("High"), "the marks show under the track: \(text)")
        // Another statement's write moves the thumb: its centre is 12 + 276 * fraction across.
        let slider = try XCTUnwrap(drawn.placed("Slider").first)
        let y = slider.minY + 18.2 + 20
        XCTAssertLessThan(try drawn.pixel(slider.minX + 12 + 276 * 0.5, y).r, 60, "the thumb at 50")
        try drawn.click("Button")
        XCTAssertEqual(drawn.state["$volume"], .number(80))
        XCTAssertTrue(drawn.screenText.contains("80%"), "\(drawn.screenText)")
        XCTAssertLessThan(try drawn.pixel(slider.minX + 12 + 276 * 0.8, y).r, 60, "the thumb at 80")
        XCTAssertGreaterThan(try drawn.pixel(slider.minX + 12 + 276 * 0.5, y).r, 200, "the track at 50")
        // A press on the track maps to a value snapped to step (SwiftUI's gestures do not reach an
        // inactive test window, so the mapping is checked here).
        let range = SliderRange(min: 0, max: 100, step: 10)
        XCTAssertEqual(range.value(at: 0.28), 30, "a press snaps to step")
        XCTAssertEqual(range.value(at: 1.2), 100)
        XCTAssertEqual(range.clamped(.nan), 0, "a value that is not finite shows min")
        XCTAssertEqual(SliderRange.readout(1234.567, unit: "$"), "$1,234.57")
        XCTAssertEqual(SliderRange(min: 0, max: -1, step: 0).max, 100, "max falls back to min + 100")
        XCTAssertEqual(SliderRange(min: 0, max: 1, step: 0.1).value(at: 0.3), 0.3)
    }

    func testACheckboxTogglesStrikesItsLabelAndARequiredOneBlocksTheSend() throws {
        let drawn = Drawn("""
        $milk = false
        root = Col([Checkbox($milk, "Buy milk", true), Text("milk=" + $milk), form])
        form = Form([Checkbox($terms, "I agree", false, {required: true}), Button("Send")])
        """, height: 400)
        try drawn.click(text: "Buy milk")
        XCTAssertEqual(drawn.state["$milk"], .bool(true))
        XCTAssertTrue(drawn.screenText.contains("milk=true"))
        let box = try XCTUnwrap(drawn.placed("Checkbox").first)
        XCTAssertLessThan(try drawn.pixel(box.minX + 2.5, box.minY + 14).r, 60, "a ticked box is ink")
        try drawn.click("Button")
        XCTAssertEqual(drawn.actions.count, 0, "an unticked required box blocks the send")
        XCTAssertTrue(drawn.screenText.contains { $0.contains("required") }, "\(drawn.screenText)")
        try drawn.click(text: "agree")
        XCTAssertFalse(drawn.screenText.contains { $0.contains("required") }, "a change clears the error")
        try drawn.click("Button")
        XCTAssertEqual(drawn.actions.map(\.humanFriendlyMessage), ["Send"])
    }

    func testARadioGroupDrawsItsThreeVariantsAndAPickWritesTheValue() throws {
        let drawn = Drawn("""
        $size = "s"
        $plan = ""
        $speed = ""
        root = Col([list, pills, cards, Text("size=" + $size + " plan=" + $plan + " speed=" + $speed)])
        list = RadioGroup($size, [{value: "s", label: "Small"}, {value: "large", label: "Large", description: "For four"}], "Size")
        pills = RadioGroup($speed, ["Slow", "Fast"], null, "pills")
        cards = RadioGroup($plan, [{value: "free", label: "Free", description: "Basics"}, {value: "pro", label: "Pro", description: "Everything"}], "Plan", "cards")
        """, height: 600)
        XCTAssertEqual(drawn.mounted["RadioGroup"], 3)
        try drawn.click(text: "Large")
        try drawn.click(text: "Fast")
        try drawn.click(text: "Everything")
        XCTAssertEqual(drawn.state["$size"], .string("large"))
        XCTAssertEqual(drawn.state["$speed"], .string("Fast"))
        XCTAssertEqual(drawn.state["$plan"], .string("pro"))
        XCTAssertTrue(drawn.screenText.contains("size=large plan=pro speed=Fast"), "\(drawn.screenText)")
        // The chosen pill is ink with on-ink text.
        let fast = try drawn.textBox("Fast")
        XCTAssertLessThan(try drawn.pixel(fast.minX - 8, fast.midY).r, 60)
    }

    func testARequiredRadioGroupInAFormShowsItsErrorUntilAPick() throws {
        let drawn = Drawn("""
        root = Form([RadioGroup("", ["Tea", "Coffee"], "Drink", "list", {required: true}), Button("Order")])
        """)
        XCTAssertTrue(drawn.screenText.contains { $0.hasPrefix("Drink") && $0.hasSuffix("*") }, "the label is marked required: \(drawn.screenText)")
        try drawn.click("Button")
        XCTAssertEqual(drawn.actions.count, 0)
        XCTAssertTrue(drawn.screenText.contains { $0.contains("This field is required") }, "\(drawn.screenText)")
        try drawn.click(text: "Coffee")
        try drawn.click("Button")
        XCTAssertEqual(drawn.actions.first?.context.fieldValue("Drink")?.displayString, "Coffee")
    }

    func testADatePickerShowsItsDateOpensACalendarAndAPickWritesYYYYMMDD() throws {
        _ = NSApplication.shared
        let drawn = Drawn("""
        $day = "2026-03-05"
        root = Col([DatePicker($day, "Arrive", "2026-03-01", "2026-03-31"), Text("day=" + $day)])
        """)
        XCTAssertTrue(drawn.screenText.contains("Mar 5, 2026"), "\(drawn.screenText)")
        try drawn.focus("DatePicker")
        drawn.settle(0.6)
        let panel = try XCTUnwrap(drawn.panels.first, "the calendar opens")
        let picker = try XCTUnwrap(Self.datePicker(in: panel.contentView))
        XCTAssertEqual(picker.minDate, CivilDay.date("2026-03-01"), "days before min are greyed out")
        picker.dateValue = try XCTUnwrap(CivilDay.date("2026-03-20"))
        _ = picker.sendAction(picker.action, to: picker.target)
        drawn.settle(0.6)
        XCTAssertEqual(drawn.state["$day"], .string("2026-03-20"))
        XCTAssertTrue(drawn.screenText.contains("Mar 20, 2026"), "\(drawn.screenText)")
        XCTAssertTrue(drawn.panels.isEmpty, "a pick closes the calendar")
        XCTAssertEqual(CivilDay.outOfRange("2026-02-28", min: "2026-03-01", max: nil), "Choose Mar 1, 2026 or later")
        XCTAssertEqual(CivilDay.outOfRange("2026-04-01", min: nil, max: "2026-03-31"), "Choose Mar 31, 2026 or earlier")
        XCTAssertNil(CivilDay.date("2026-02-30"), "a day that does not exist")
        XCTAssertEqual(CivilDay.text(try XCTUnwrap(CivilDay.date("2026-12-09"))), "2026-12-09")
    }

    func testAnEmptyDatePickerSaysSelectADate() throws {
        let drawn = Drawn(#"root = Col([DatePicker("", "When")])"#)
        XCTAssertTrue(drawn.screenText.contains("Select a date"), "\(drawn.screenText)")
    }

    func testChoicesAreInertWhileTheMessageStreams() throws {
        let source = """
        $on = false
        $mode = "alpha"
        root = Col([Checkbox($on, "Toggle"), SegmentedControl($mode, ["alpha", "beta"])])
        """
        let drawn = Drawn(source, streaming: true)
        try drawn.click(text: "Toggle")
        try drawn.click(text: "beta")
        XCTAssertNotEqual(drawn.state["$on"], .bool(true))
        XCTAssertNotEqual(drawn.state["$mode"], .string("beta"))
        drawn.update(source)
        try drawn.click(text: "Toggle")
        XCTAssertEqual(drawn.state["$on"], .bool(true))
    }

    /// The options are the runtime's typed union `string | {value: string, label: string}`: a number
    /// is its text, and an object needs both strings. Upstream's `toOption` also took an object with
    /// only a label, or with a number for its value; those are dropped here (README, Differences).
    func testAnOptionIsATextOrAnObjectWithValueAndLabel() {
        func option(_ value: OpenUIValue) -> OIUOptionItem? { OIUOption._openUIDecode(value, in: .none)?.item }
        XCTAssertEqual(option(.string("Tea")), OIUOptionItem(value: "Tea", label: "Tea"))
        XCTAssertEqual(option(.number(3)), OIUOptionItem(value: "3", label: "3"))
        XCTAssertEqual(option(.record([("value", .string("t")), ("label", .string("Tea"))])), OIUOptionItem(value: "t", label: "Tea"))
        XCTAssertNil(option(.record([("label", .string("Only a label"))])))
        XCTAssertNil(option(.record([("value", .number(2)), ("label", .string("Two"))])))
        XCTAssertNil(option(.null))
        let choice = OIUChoiceOption._openUIDecode(.record([("value", .string("pro")), ("label", .string("Pro")),
                                                            ("description", .string("For teams"))]), in: .none)
        XCTAssertEqual(choice?.item, OIUOptionItem(value: "pro", label: "Pro", description: "For teams"))
    }

    func testAListOfNumbersDrawsAsOptions() throws {
        let drawn = Drawn("""
        $n = "2"
        root = Col([SegmentedControl($n, [1, 2, 3]), Text("n=" + $n)])
        """)
        try drawn.click(text: "3")
        XCTAssertEqual(drawn.state["$n"], .string("3"))
    }

    /// The AppKit date picker inside a view tree.
    static func datePicker(in root: NSView?) -> NSDatePicker? {
        var pending = root.map { [$0] } ?? []
        while let view = pending.popLast() {
            if let picker = view as? NSDatePicker { return picker }
            pending.append(contentsOf: view.subviews)
        }
        return nil
    }
}
#endif

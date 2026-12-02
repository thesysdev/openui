// Input, TextArea and Form drawn from OpenUI Lang programs, typed into and submitted: a field writes
// its binding (or its own field in the form) as it is edited and other statements update; a number
// field stores numbers and null when emptied; a Form's submit Button checks the fields on screen,
// shows each error under its field and blocks the send, then sends with the form's values. Ported
// from openui-rs's TextInputTests, TextInputDrawingTests and ButtonActionTests.
#if os(macOS)
import OpenUI
import SwiftUI
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class FormDrawingTests: XCTestCase {
    /// Backspace, as AppKit numbers keys.
    func erase(_ drawn: Drawn, _ count: Int) {
        for _ in 0..<count { drawn.key(51, characters: "\u{7f}") }
    }

    func testAnInputWritesItsBindingAsItIsTypedAndOtherStatementsUpdate() throws {
        let drawn = Drawn("""
        $name = ""
        root = Col([Input($name, "Name", "text", "Your name"), Text("Hi " + $name)])
        """)
        XCTAssertTrue(drawn.screenText.contains("Your name"), "the placeholder shows")
        try drawn.focus("Input")
        drawn.type("Asha")
        XCTAssertEqual(drawn.state["$name"], .string("Asha"))
        XCTAssertTrue(drawn.screenText.contains("Hi Asha"), "\(drawn.screenText)")
    }

    func testANumberFieldStoresNumbersKeepsItsDraftAndNullWhenEmptied() throws {
        let drawn = Drawn("""
        $n = null
        root = Col([Input($n, "Count", "number"), Text("n=" + $n)])
        """)
        try drawn.focus("Input")
        drawn.type("1,2")
        XCTAssertEqual(drawn.state["$n"], .number(12), "commas are removed")
        drawn.type(".")
        XCTAssertEqual(drawn.state["$n"], .number(12), "\"12.\" parses as 12")
        drawn.type("x")
        XCTAssertEqual(drawn.state["$n"], .number(12), "a draft that does not parse writes nothing")
        XCTAssertTrue(drawn.screenText.contains { $0.contains("1,2.x") }, "the draft stays on screen")
        erase(drawn, 5)
        XCTAssertEqual(drawn.state["$n"]?.isNull, true, "an emptied number field holds null")
    }

    func testAnUnboundInputKeepsItsValueInTheMessageStateUnderItsStatement() throws {
        let drawn = Drawn("""
        root = Col([email, notes])
        email = Input("", "Email")
        notes = TextArea("", "Notes", "Anything else?", 4)
        """)
        try drawn.focus("Input")
        drawn.type("a@b.c")
        XCTAssertEqual(drawn.state["email"]?[key: "value"], .string("a@b.c"), "\(drawn.state)")
        let area = try XCTUnwrap(drawn.placed("TextArea").first)
        // 4 rows of 24 points, 7 points of padding and the border above and below, under the label.
        XCTAssertEqual(area.height, 20 + 8 + 4 * 24 + 16, accuracy: 1)
        try drawn.focus("TextArea", 0, y: 60)
        drawn.type("Hi")
        XCTAssertEqual(drawn.state["notes"]?[key: "value"], .string("Hi"))
    }

    func testAFormsSendChecksTheFieldsShowsErrorsAndSendsTheFormsValues() throws {
        let drawn = Drawn("""
        root = Col([form])
        form = Form([name, email, Button("Send", @ToAssistant("Here is my review"))])
        name = Input("", "Name", "text", null, {required: true, minLength: 2})
        email = Input("", "Email", "text", null, {required: true, email: true})
        """, height: 500)
        let labels = drawn.screenText
        XCTAssertTrue(labels.contains { $0.hasPrefix("Name") && $0.hasSuffix("*") }, "a required field is marked: \(labels)")
        try drawn.click("Button")
        XCTAssertEqual(drawn.actions.count, 0, "an invalid form does not send")
        let errors = drawn.screenText.filter { $0.contains("required") }
        XCTAssertEqual(errors.count, 2, "each error shows under its field: \(drawn.screenText)")
        try drawn.focus("Input", 0)
        drawn.type("Asha")
        try drawn.focus("Input", 1)
        drawn.type("asha@example.com")
        try drawn.click("Button")
        XCTAssertEqual(drawn.actions.map(\.humanFriendlyMessage), ["Here is my review"])
        let event = try XCTUnwrap(drawn.actions.first)
        XCTAssertEqual(event.formName, "form")
        XCTAssertEqual(event.context.fieldValue("email")?.displayString, "asha@example.com")
        XCTAssertEqual(event.context.fieldValue("name")?.displayString, "Asha")
        XCTAssertFalse(drawn.screenText.contains { $0.contains("required") }, "the errors went")
    }

    func testASetOnlyPressInAFormDoesNotCheckTheFields() throws {
        let drawn = Drawn("""
        $step = 0
        root = Form([Input("", "Name", "text", null, {required: true}), Button("Next", @Set($step, 1)), Text("step " + $step)])
        """)
        try drawn.click("Button")
        XCTAssertEqual(drawn.state["$step"], .number(1))
        XCTAssertFalse(drawn.screenText.contains { $0.contains("required") })
    }

    func testLeavingAFieldChecksItsRulesAndAnEditClearsTheError() throws {
        let drawn = Drawn("""
        root = Col([Form([Input("", "Name", "text", null, {minLength: 3}), Input("", "Other")])])
        """)
        try drawn.focus("Input", 0)
        drawn.type("ab")
        try drawn.focus("Input", 1)
        XCTAssertTrue(drawn.screenText.contains { $0.contains("at least 3") }, "\(drawn.screenText)")
        try drawn.focus("Input", 0)
        drawn.type("c")
        XCTAssertFalse(drawn.screenText.contains { $0.contains("at least 3") })
    }

    func testFieldsAreDisabledWhileTheMessageStreams() throws {
        let source = """
        $name = "A"
        root = Col([Input($name, "Name")])
        """
        let drawn = Drawn(source, streaming: true)
        try drawn.focus("Input")
        drawn.type("x")
        XCTAssertNotEqual(drawn.state["$name"], .string("Ax"))
        drawn.update(source)
        try drawn.focus("Input")
        drawn.type("x")
        XCTAssertEqual(drawn.state["$name"], .string("Ax"))
    }

    func testTheFormsClosingButtonSitsTheActionGapUnderTheFields() throws {
        let drawn = Drawn("""
        root = Form([Input("", "Name"), Button("Send")])
        """)
        let field = try XCTUnwrap(drawn.placed("Input").first)
        let button = try XCTUnwrap(drawn.placed("Button").first)
        XCTAssertEqual(button.minY - field.maxY, 40, accuracy: 0.5)
    }
}
#endif

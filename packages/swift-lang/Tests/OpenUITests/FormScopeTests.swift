// OpenUIForm's scope is what its content draws (react-lang FormNameContext through the environment):
// several forms in one component, forms of children a parent draws itself (a typed prop), a field
// outside the block, a form that leaves the screen, and `submit` outside a message.
#if os(macOS)
import AppKit
@_spi(OpenUIApp) @testable import OpenUI
@testable import OpenUIApp
import SwiftUI
import XCTest

/// What the test components saw.
@MainActor enum FS {
    static var forms: [String: OpenUIFormScope] = [:]
    static var values: [String: Binding<String?>] = [:]
    static var errors: [String: String] = [:]
    static var flags: [Binding<Bool?>] = []
    static var triggers: [OpenUITrigger] = []
    static var plans: [String: OpenUIActionPlan] = [:]
    static func reset() { forms = [:]; values = [:]; errors = [:]; flags = []; triggers = []; plans = [:] }
}

/// A card of booking forms (drawn by the card itself: a typed prop).
@OpenUIComponent
struct FormCard: View {
    var forms: [BookingForm]
    var body: some View {
        VStack { ForEach(forms.indices, id: \.self) { forms[$0] } }
    }
}

/// A booking form: its seats in the form, its note after it.
@OpenUIComponent
struct BookingForm: View {
    var name: String
    var seats: [SeatField]
    var note: SeatField?
    var flags: [Flag] = []
    var body: some View {
        VStack {
            OpenUIForm(name) { form in
                let _ = FS.forms[name] = form
                ForEach(seats.indices, id: \.self) { seats[$0] }
                ForEach(flags.indices, id: \.self) { flags[$0] }
            }
            if let note { note }
        }
    }
}

/// A seat.
@OpenUIComponent
struct SeatField: View {
    var name: String
    var rules: OpenUIRules?
    @OpenUIBinding var value: String?
    var body: some View {
        OpenUIFormField(name, value: $value, rules: rules) { field in
            let _ = FS.values[name] = field.$value
            let _ = FS.errors[name] = field.error
            Text(field.value ?? "")
        }
    }
}

/// A two-way switch written without a form field, with its own button.
@OpenUIComponent
struct Flag: View {
    @OpenUIBinding var on: Bool?
    @Environment(\.openUITrigger) private var trigger
    var body: some View {
        let _ = FS.flags.append($on.binding)
        let _ = FS.triggers.append(trigger)
        Text(on == true ? "on" : "off")
    }
}

/// Two forms in one component.
@OpenUIComponent
struct TwoForms: View {
    var rules: OpenUIRules?
    @OpenUIBinding var x: String?
    @OpenUIBinding var y: String?
    var body: some View {
        VStack {
            OpenUIForm("x") { form in
                let _ = FS.forms["x"] = form
                OpenUIFormField("x", value: $x, rules: rules) { field in
                    let _ = FS.values["x"] = field.$value
                    let _ = FS.errors["x"] = field.error
                    Text(field.value ?? "")
                }
            }
            OpenUIForm("y") { form in
                let _ = FS.forms["y"] = form
                OpenUIFormField("y", value: $y, rules: rules) { field in
                    let _ = FS.values["y"] = field.$value
                    let _ = FS.errors["y"] = field.error
                    Text(field.value ?? "")
                }
            }
        }
    }
}

/// A form drawn only while `open`.
@OpenUIComponent
struct MaybeForm: View {
    var open: Bool
    var fields: [SeatField]
    var body: some View {
        if open {
            OpenUIForm("maybe") { form in
                let _ = FS.forms["maybe"] = form
                ForEach(fields.indices, id: \.self) { fields[$0] }
            }
        }
    }
}

/// A form of tag pickers.
@OpenUIComponent
struct TagForm: View {
    var name: String
    var tags: [TagPicker]
    var body: some View {
        OpenUIForm(name) { form in
            let _ = FS.forms[name] = form
            ForEach(tags.indices, id: \.self) { tags[$0] }
        }
    }
}

/// A tag kept under its name (no value prop, as react-ui Chips).
@OpenUIComponent
struct TagPicker: View {
    var name: String
    var rules: OpenUIRules?
    var preset: String?
    var body: some View {
        OpenUIFormField(name, rules: rules, default: preset) { (field: OpenUIField<String?>) in
            let _ = FS.values[name] = field.$value
            let _ = FS.errors[name] = field.error
            Text(field.value ?? "-")
        }
    }
}

/// A list item that presses with its item context (react-ui card blocks' `withItemContext`).
@OpenUIComponent
struct ItemCard: View {
    var title: String
    var onPick: OpenUIActionPlan?
    @Environment(\.openUITrigger) private var trigger
    var body: some View {
        let _ = FS.triggers.append(trigger)
        let _ = onPick.map { FS.plans[title] = $0 }
        Text(title)
    }
}

/// Item cards.
@OpenUIComponent
struct ItemList: View {
    var items: [ItemCard]
    var body: some View {
        VStack { ForEach(items.indices, id: \.self) { items[$0] } }
    }
}

@MainActor
final class FormScopeTests: XCTestCase {
    static let library = OpenUILibrary(root: FormCard.self, components: [FormCard.self, BookingForm.self, SeatField.self, Flag.self])

    override func setUp() { MainActor.assumeIsolated { FS.reset() } }

    func settle(_ s: Double = 0.2) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }

    func host<V: View>(_ view: V) -> NSWindow {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 800), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: view.frame(width: 358))
        window.orderFront(nil)
        return window
    }

    /// Draws `source` and waits until `drawn` holds.
    func render(_ library: OpenUILibrary, _ source: String, events: @escaping @MainActor (OpenUIActionEvent) -> Void = { _ in },
                until drawn: () -> Bool) -> (OpenUISession, NSWindow) {
        let session = OpenUISession(library: library, onAction: events)
        session.update(source: source, isStreaming: false)
        let window = host(OpenUIView(session: session))
        settle(until: drawn)
        return (session, window)
    }

    /// Two BookingForms in a card: submitting "a" validates only a's fields (not b's, not a's note
    /// drawn after the form) and sends formName "a" with a's values.
    func testFormsOfChildrenTheParentDrawsAreSeparate() {
        var events: [String] = []
        let (session, w) = render(Self.library, """
            root = FormCard([a, b])
            a = BookingForm("a", [SeatField("a1", {required: true})], SeatField("aNote", {required: true}), [Flag()])
            b = BookingForm("b", [SeatField("b1", {required: true})])
            """, events: { events.append("\($0.humanFriendlyMessage)|\($0.formName ?? "-")") },
            until: { FS.forms["a"] != nil && FS.forms["b"] != nil && FS.values["a1"] != nil && FS.values["aNote"] != nil && !FS.flags.isEmpty })
        settle(until: { session.registeredFields(FS.forms["a"]) == ["a1"] && session.registeredFields(FS.forms["b"]) == ["b1"] })
        FS.forms["a"]?.submit("Book", nil)
        settle(until: { FS.errors["a1"] == "This field is required" })
        XCTAssertEqual(events, [], "a1 is required and empty")
        XCTAssertEqual(FS.errors["a1"], "This field is required")
        XCTAssertNil(FS.errors["b1"], "b is another form")
        XCTAssertNil(FS.errors["aNote"], "the note is drawn outside a's OpenUIForm block")

        FS.values["a1"]?.wrappedValue = "12A"
        FS.values["aNote"]?.wrappedValue = "window"
        settle(until: { session.state["a"]?[key: "a1"]?[key: "value"] == .string("12A") && session.state["aNote"]?[key: "value"] == .string("window") })
        XCTAssertEqual(session.state["a"]?[key: "a1"]?[key: "value"], .string("12A"))
        XCTAssertNil(session.state["a"]?[key: "aNote"], "the note is not in a's entry")
        XCTAssertEqual(session.state["aNote"]?[key: "value"], .string("window"), "the note is stored at page level")
        FS.forms["a"]?.submit("Book", nil)
        settle(until: { events == ["Book|a"] })
        XCTAssertEqual(events, ["Book|a"])
        XCTAssertNil(FS.errors["b1"])

        // A child the form's component draws itself (a typed prop) is in the form: its two-way
        // value is stored in a's entry, and its own trigger presses in a.
        FS.flags.last?.wrappedValue = true
        settle(until: { session.state["a"]?[key: "on"]?[key: "value"] == .bool(true) })
        XCTAssertEqual(session.state["a"]?[key: "on"]?[key: "value"], .bool(true))
        FS.triggers.last?("Flag", nil, validateForm: false)
        settle(until: { events == ["Book|a", "Flag|a"] })
        XCTAssertEqual(events, ["Book|a", "Flag|a"])

        FS.forms["b"]?.submit("Book", nil)
        settle(until: { FS.errors["b1"] == "This field is required" })
        XCTAssertEqual(events, ["Book|a", "Flag|a"], "b1 is required and empty")
        XCTAssertEqual(FS.errors["b1"], "This field is required")
        XCTAssertNil(FS.errors["a1"])
        _ = w
    }

    /// A form whose fields are bound to `$variables` stores no entry: as react-lang `getFormPayload`, its
    /// event sends the whole state, and the saved state holds the declared defaults with the edit.
    func testFormOfBoundFieldsSendsThePageStateWithItsVariables() {
        var states: [OpenUIState] = []
        var saved: [OpenUIState] = []
        let session = OpenUISession(library: Self.library, onAction: { if let s = $0.formState { states.append(s) } },
                                    onStateUpdate: { saved.append($0) })
        session.update(source: """
            $seat = ""
            $trip = "Round trip"
            root = FormCard([trip])
            trip = BookingForm("trip", [SeatField("seat", null, $seat)])
            """, isStreaming: false)
        let w = host(OpenUIView(session: session))
        settle(until: { FS.forms["trip"] != nil && FS.values["seat"] != nil })
        XCTAssertEqual(saved.count, 0, "declared defaults fire no onStateUpdate")
        FS.values["seat"]?.wrappedValue = "12A"
        settle(until: { session.state["$seat"] == .string("12A") })
        let expected = OpenUIState(["$seat": .string("12A"), "$trip": .string("Round trip")])
        XCTAssertEqual(saved.last?.json, expected.json)
        FS.forms["trip"]?.submit("Book", nil)
        settle(until: { !states.isEmpty })
        XCTAssertEqual(states.first?.json, expected.json)
        _ = w
    }

    /// Two OpenUIForms in one component validate and submit independently.
    func testTwoFormsInOneComponent() {
        var events: [String] = []
        let library = OpenUILibrary(root: TwoForms.self, components: [TwoForms.self])
        let (session, w) = render(library, "root = TwoForms({required: true})",
                                  events: { events.append("\($0.humanFriendlyMessage)|\($0.formName ?? "-")") },
                                  until: { FS.forms["x"] != nil && FS.forms["y"] != nil && FS.values["y"] != nil })
        settle(until: { session.registeredFields(FS.forms["x"]) == ["x"] && session.registeredFields(FS.forms["y"]) == ["y"] })
        FS.values["y"]?.wrappedValue = "filled"
        settle(until: { session.state["y"]?[key: "y"]?[key: "value"] == .string("filled") })
        XCTAssertEqual(session.state["y"]?[key: "y"]?[key: "value"], .string("filled"))
        XCTAssertNil(session.state["x"]?[key: "y"])
        FS.forms["x"]?.submit("Send", nil)
        settle(until: { FS.errors["x"] == "This field is required" })
        XCTAssertEqual(events, [])
        XCTAssertEqual(FS.errors["x"], "This field is required")
        XCTAssertNil(FS.errors["y"])
        FS.forms["y"]?.submit("Send", nil)
        settle(until: { events == ["Send|y"] })
        XCTAssertEqual(events, ["Send|y"])
        _ = w
    }

    /// A form that leaves the screen takes its validation messages with it.
    func testRemovingTheFormRemovesItsScope() {
        let library = OpenUILibrary(root: MaybeForm.self, components: [MaybeForm.self, SeatField.self])
        let (session, w) = render(library, "root = MaybeForm(true, [SeatField(\"m1\", {required: true})])",
                                  until: { FS.forms["maybe"] != nil })
        settle(until: { session.registeredFields(FS.forms["maybe"]) == ["m1"] })
        FS.forms["maybe"]?.submit("Go", nil)
        settle(until: { FS.errors["m1"] == "This field is required" })
        XCTAssertEqual(FS.errors["m1"], "This field is required")
        session.update(source: "root = MaybeForm(false, [SeatField(\"m1\", {required: true})])", isStreaming: false)
        settle()
        FS.reset()
        session.update(source: "root = MaybeForm(true, [SeatField(\"m1\", {required: true})])", isStreaming: false)
        settle(until: { FS.values["m1"] != nil && FS.forms["maybe"] != nil })
        XCTAssertNotNil(FS.values["m1"], "the field drew again")
        XCTAssertNil(FS.errors["m1"], "the message left with the form")
        _ = w
    }

    /// A field with no value prop: its default is stored under its name once the message is done,
    /// edits are stored there, and with no default nothing is stored until an edit.
    func testFieldWithoutValuePropKeepsItsValueUnderItsName() {
        var events: [String] = []
        let library = OpenUILibrary(root: TagForm.self, components: [TagForm.self, TagPicker.self])
        let (session, w) = render(library, """
            root = TagForm("trip", [TagPicker("tag", {required: true}, "a"), TagPicker("tag2", {required: true})])
            """, events: { events.append("\($0.humanFriendlyMessage)|\($0.formName ?? "-")") },
            until: { FS.forms["trip"] != nil && FS.values["tag2"] != nil })
        settle(until: { session.registeredFields(FS.forms["trip"]).count == 2 })
        settle(until: { session.state["trip"]?[key: "tag"]?[key: "value"] == .string("a") })
        XCTAssertEqual(session.state["trip"]?[key: "tag"]?[key: "value"], .string("a"))
        XCTAssertNil(session.state["trip"]?[key: "tag2"], "no default: nothing stored")
        FS.forms["trip"]?.submit("Send", nil)
        settle(until: { FS.errors["tag2"] == "This field is required" })
        XCTAssertEqual(events, [], "tag2 is required and empty")
        XCTAssertEqual(FS.errors["tag2"], "This field is required")
        XCTAssertNil(FS.errors["tag"])
        FS.values["tag"]?.wrappedValue = "b"
        FS.values["tag2"]?.wrappedValue = "c"
        settle(until: { session.state["trip"]?[key: "tag"]?[key: "value"] == .string("b") && session.state["trip"]?[key: "tag2"]?[key: "value"] == .string("c") })
        XCTAssertEqual(session.state["trip"]?[key: "tag"]?[key: "value"], .string("b"))
        XCTAssertEqual(session.state["trip"]?[key: "tag2"]?[key: "value"], .string("c"))
        FS.forms["trip"]?.submit("Send", nil)
        settle(until: { events == ["Send|trip"] })
        XCTAssertEqual(events, ["Send|trip"])
        _ = w
    }

    /// A cleared field stores its default again (react-ui `useHydrateDefaultFieldValue` runs again
    /// on a cleared value); one with no default stays cleared.
    func testClearedFieldStoresItsDefaultAgain() {
        let library = OpenUILibrary(root: TagForm.self, components: [TagForm.self, TagPicker.self])
        let (session, w) = render(library, """
            root = TagForm("trip", [TagPicker("tag", null, "a"), TagPicker("tag2")])
            """, until: { FS.values["tag"] != nil && FS.values["tag2"] != nil })
        FS.values["tag"]?.wrappedValue = "b"
        FS.values["tag2"]?.wrappedValue = "c"
        settle(until: { session.state["trip"]?[key: "tag"]?[key: "value"] == .string("b") })
        XCTAssertEqual(session.state["trip"]?[key: "tag"]?[key: "value"], .string("b"))
        FS.values["tag"]?.wrappedValue = nil
        FS.values["tag2"]?.wrappedValue = nil
        settle(until: { session.state["trip"]?[key: "tag"]?[key: "value"] == .string("a") && session.state["trip"]?[key: "tag2"]?[key: "value"] == .null })
        XCTAssertEqual(session.state["trip"]?[key: "tag"]?[key: "value"], .string("a"))
        XCTAssertEqual(FS.values["tag"]?.wrappedValue, "a")
        XCTAssertEqual(session.state["trip"]?[key: "tag2"]?[key: "value"], .null)
        _ = w
    }

    /// Outside a message (a `#Preview`) a field with no value prop keeps its value locally.
    func testFieldWithoutValuePropOutsideAMessage() {
        let w = host(TagPicker(name: "p", rules: nil, preset: "x"))
        settle(until: { FS.values["p"] != nil })
        XCTAssertEqual(FS.values["p"]?.wrappedValue, "x")
        FS.values["p"]?.wrappedValue = "y"
        settle(until: { FS.values["p"]?.wrappedValue == "y" })
        XCTAssertEqual(FS.values["p"]?.wrappedValue, "y")
        _ = w
    }

    /// `trigger(label, action, itemContext:)` is react-ui `withItemContext`: `@ToAssistant` steps
    /// get `Selected item: <JSON>` in their context (after an existing one, undefined keys
    /// dropped); other steps run as written; with no action the event's params are the item's fields.
    func testTriggerWithItemContext() {
        var events: [OpenUIActionEvent] = []
        let library = OpenUILibrary(root: ItemList.self, components: [ItemList.self, ItemCard.self])
        let (session, w) = render(library, """
            root = ItemList([a, b])
            $picked = ""
            a = ItemCard("A", Action([@ToAssistant("Pick A"), @ToAssistant("Again", "ctx"), @Set($picked, "A")]))
            b = ItemCard("B")
            """, events: { events.append($0) }, until: { FS.triggers.count >= 2 && FS.plans["A"] != nil })
        let item: OpenUIValue = .record([("itemIndex", .number(0)), ("itemTitle", .string("A"))])
        FS.triggers.first?("A", FS.plans["A"], validateForm: false, itemContext: item)
        settle(until: { session.state["$picked"] == .string("A") && events.count == 2 })
        let contexts = events.map { event -> String? in
            guard case .continueConversation(_, let context, _) = event else { return nil }
            return context?.stringValue
        }
        XCTAssertEqual(contexts, ["Selected item: {\"itemIndex\":0,\"itemTitle\":\"A\"}",
                                  "ctx\nSelected item: {\"itemIndex\":0,\"itemTitle\":\"A\"}"])
        XCTAssertEqual(session.state["$picked"], .string("A"))

        events = []
        FS.triggers.last?("B", nil, validateForm: false, itemContext: .record([("itemIndex", .number(1))]))
        settle(until: { !events.isEmpty })
        XCTAssertEqual(events.map(\.humanFriendlyMessage), ["B"])
        XCTAssertEqual(events.map(\.type), ["continue_conversation"])
        XCTAssertEqual(events.first?.params, .record([("itemIndex", .number(1))]),
                       "react-ui withItemContext(undefined, item): params are the item's fields")
        guard case .continueConversation(_, let context, _) = events.first else { return XCTFail("\(events)") }
        XCTAssertNil(context, "no `context` field in the item")

        events = []
        FS.triggers.last?("B", nil, validateForm: false, itemContext: .record([]))
        settle(until: { !events.isEmpty })
        XCTAssertEqual(events.map(\.humanFriendlyMessage), ["B"])
        XCTAssertEqual(events.first?.params, .record([]), "an empty item context: a press with no action")
        _ = w
    }

    /// Outside a message (a `#Preview`) `submit` runs the action's preview handler.
    func testSubmitOutsideAMessageRunsThePreviewHandler() {
        var ran: [String] = []
        let w = host(BookingForm(name: "p", seats: [SeatField(name: "s1", rules: OpenUIRules(required: true), value: nil)], note: nil))
        settle(until: { FS.forms["p"] != nil })
        FS.forms["p"]?.submit("Book", OpenUIActionPlan { ran.append("book") })
        XCTAssertEqual(ran, ["book"])
        FS.forms["p"]?.submit("Book", nil)
        XCTAssertEqual(ran, ["book"], "no action: nothing to run")
        _ = w
    }
}
#endif

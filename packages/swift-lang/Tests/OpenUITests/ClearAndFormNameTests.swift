// `$binding.clear()` (react-lang useStateField's setter with null) and `@Environment(\.openUIFormName)`
// (react-lang useFormName()), each against react-lang 1.2's behaviour captured in jsdom.
#if os(macOS)
import AppKit
@_spi(OpenUIApp) @testable import OpenUI
@testable import OpenUIApp
import SwiftUI
import XCTest

@MainActor enum CF {
    static var counts: [String: OpenUIBinding<Double>] = [:]
    static var notes: [String: Binding<String?>] = [:]
    static var errors: [String: String] = [:]
    static var forms: [String: OpenUIFormScope] = [:]
    static var formNames: [String: String] = [:]
    static func reset() { counts = [:]; notes = [:]; errors = [:]; forms = [:]; formNames = [:] }
}

/// A two-way count.
@OpenUIName("Stepper")
@OpenUIComponent
struct CFStepper: View {
    var id: String
    @OpenUIBinding var count: Double
    var body: some View {
        let _ = CF.counts[id] = $count
        Text("\(count)")
    }
}

/// An optional text field.
@OpenUIName("Note")
@OpenUIComponent
struct CFNote: View {
    var name: String
    var rules: OpenUIRules?
    @OpenUIBinding var value: String?
    var body: some View {
        OpenUIFormField(name, value: $value, rules: rules) { field in
            let _ = CF.notes[name] = field.$value
            let _ = CF.errors[name] = field.error
            Text(field.value ?? "")
        }
    }
}

/// Shows the form it is drawn in.
@OpenUIName("Probe")
@OpenUIComponent
struct CFProbe: View {
    var label: String
    @Environment(\.openUIFormName) private var formName
    var body: some View {
        let _ = CF.formNames[label] = formName ?? "(none)"
        Text(label)
    }
}

/// A form.
@OpenUIName("Form")
@OpenUIComponent
struct CFForm: View {
    var name: String
    var fields: OpenUIChildren
    var body: some View {
        OpenUIForm(name) { form in
            let _ = CF.forms[name] = form
            VStack { fields }
        }
    }
}

/// The screen.
@OpenUIName("Stack")
@OpenUIComponent
struct CFStack: View {
    var children: OpenUIChildren
    var body: some View { VStack { children } }
}

@MainActor
final class ClearAndFormNameTests: XCTestCase {
    static let library = OpenUILibrary(root: CFStack.self, components: [CFStack.self, CFStepper.self, CFNote.self, CFProbe.self, CFForm.self])

    override func setUp() { MainActor.assumeIsolated { CF.reset() } }

    func settle(_ s: Double = 0.2) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }

    /// Draws `source` and waits until `drawn` holds.
    func render(_ source: String, until drawn: () -> Bool) -> (OpenUISession, NSWindow) {
        let session = OpenUISession(library: Self.library)
        session.update(source: source, isStreaming: false)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).frame(width: 358))
        window.orderFront(nil)
        settle(until: drawn)
        return (session, window)
    }

    /// react: `$count = 2` cleared stores undefined (the state has no `$count`; the default does not come
    /// back); a literal `Stepper(3)` set to 4 then cleared stores `{"count":{"value":null}}` and shows 3 again.
    func testClearSetsTheValueToNullAsReactsSetter() {
        let (session, w) = render("$count = 2\nroot = Stack([Stepper(\"v\", $count), Stepper(\"l\", 3)])",
                                  until: { CF.counts["v"] != nil && CF.counts["l"] != nil })
        CF.counts["v"]?.clear()
        settle(until: { session.state.json == "{}" && CF.counts["v"]?.wrappedValue == 0 })
        XCTAssertEqual(session.state.json, "{}")
        XCTAssertEqual(CF.counts["v"]?.wrappedValue, 0, "the type's empty value")
        session.update(source: "$count = 2\nroot = Stack([Stepper(\"v\", $count), Stepper(\"l\", 3)])", isStreaming: false)
        settle()
        XCTAssertEqual(CF.counts["v"]?.wrappedValue, 0, "the default is not applied again")
        let literal = CF.counts["l"]
        literal?.wrappedValue = 4
        settle(until: { session.state["count"] != nil })
        literal?.clear()
        settle(until: { session.state.json == #"{"count":{"value":null}}"# })
        XCTAssertEqual(session.state.json, #"{"count":{"value":null}}"#)
        XCTAssertEqual(CF.counts["l"]?.wrappedValue, 3, "the literal again")
        let preview = OpenUIBinding(wrappedValue: 5.0)
        preview.clear()
        XCTAssertEqual(preview.wrappedValue, 5)
        _ = w
    }

    /// react: a required field typed "x" then set to null stores `{"contact":{"name":{"value":null}}}`; submit
    /// fails with "This field is required".
    func testAFormFieldSetToNullFailsRequired() {
        var events: [String] = []
        let session = OpenUISession(library: Self.library, onAction: { events.append($0.humanFriendlyMessage) })
        session.update(source: "root = Stack([Form(\"contact\", [Note(\"name\", {required: true})])])", isStreaming: false)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).frame(width: 358))
        window.orderFront(nil)
        settle(until: { session.registeredFields(CF.forms["contact"]) == ["name"] })
        CF.notes["name"]?.wrappedValue = "x"
        settle(until: { session.state["contact"]?[key: "name"]?[key: "value"] == .string("x") })
        CF.notes["name"]?.wrappedValue = nil
        settle(until: { session.state.json == #"{"contact":{"name":{"value":null}}}"# })
        XCTAssertEqual(session.state.json, #"{"contact":{"name":{"value":null}}}"#)
        CF.forms["contact"]?.submit("Send", nil)
        settle(until: { CF.errors["name"] == "This field is required" })
        XCTAssertEqual(events, [])
        XCTAssertEqual(CF.errors["name"], "This field is required")
        _ = window
    }

    /// react `useFormName()` (captured): undefined at page level, "booking" in Form("booking"), "inner" in a
    /// Form("inner") nested in it.
    func testTheFormNameIsTheInnermostForm() {
        let (_, w) = render("root = Stack([Probe(\"top\"), Form(\"booking\", [Probe(\"a\"), Form(\"inner\", [Probe(\"b\")])])])",
                            until: { CF.formNames.count == 3 })
        XCTAssertEqual(CF.formNames, ["top": "(none)", "a": "booking", "b": "inner"])
        _ = w
    }
}
#endif

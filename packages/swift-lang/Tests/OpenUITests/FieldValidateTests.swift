// `field.validate()` (react-lang `validateField`, called by react-ui's choice controls after each
// pick: RadioGroup, Select, Chips, CheckBoxGroup, Slider, DatePicker, OptionCards).
#if os(macOS)
import AppKit
@_spi(OpenUIApp) @testable import OpenUI
@testable import OpenUIApp
import SwiftUI
import XCTest

@MainActor enum FV {
    static var picks: [String: (String?) -> Void] = [:]
    static var errors: [String: String] = [:]
    static func reset() { picks = [:]; errors = [:] }
}

/// A choice control: a pick sets the value and validates it, as react-ui's Select does.
@OpenUIName("Pick")
@OpenUIComponent
struct FVPick: View {
    var name: String
    var rules: OpenUIRules?
    @OpenUIBinding var value: String?
    var body: some View {
        OpenUIFormField(name, value: $value, rules: rules) { field in
            let _ = FV.picks[name] = { pick in
                field.value = pick
                field.validate()
            }
            let _ = FV.errors[name] = field.error
            Text(field.value ?? "")
        }
    }
}

/// A form.
@OpenUIName("Form")
@OpenUIComponent
struct FVForm: View {
    var name: String
    var fields: OpenUIChildren
    var body: some View { OpenUIForm(name) { _ in VStack { fields } } }
}

/// The screen.
@OpenUIName("Stack")
@OpenUIComponent
struct FVStack: View {
    var children: OpenUIChildren
    var body: some View { VStack { children } }
}

@MainActor
final class FieldValidateTests: XCTestCase {
    static let library = OpenUILibrary(root: FVStack.self, components: [FVStack.self, FVPick.self, FVForm.self])

    override func setUp() { MainActor.assumeIsolated { FV.reset() } }

    func settle(_ s: Double = 0.2) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }

    /// react-ui Select with `{email: true}`: picking "x" shows "Please enter a valid email" at once (no
    /// submit, no blur); picking "a@b.co" clears it. Outside a form a pick shows nothing.
    func testValidateShowsTheErrorAtOnceAndClearsIt() {
        let session = OpenUISession(library: Self.library)
        session.update(source: "root = Stack([Form(\"f\", [Pick(\"contact\", {email: true})]), Pick(\"loose\", {email: true})])",
                       isStreaming: false)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).frame(width: 358))
        window.orderFront(nil)
        settle(until: { FV.picks["contact"] != nil && FV.picks["loose"] != nil })
        XCTAssertNil(FV.errors["contact"])
        FV.picks["contact"]?("x")
        settle(until: { FV.errors["contact"] == "Please enter a valid email" })
        XCTAssertEqual(FV.errors["contact"], "Please enter a valid email")
        FV.picks["contact"]?("a@b.co")
        settle(until: { FV.errors["contact"] == nil })
        XCTAssertNil(FV.errors["contact"])
        FV.picks["loose"]?("x")
        settle()
        XCTAssertNil(FV.errors["loose"], "outside a form")
        _ = window
    }
}
#endif

// Golden tests of the macros: one full expansion (what a component turns into), and every
// diagnostic the macro gives instead of a confusing compiler error.
import SwiftSyntaxMacros
import SwiftSyntaxMacrosTestSupport
import XCTest
import OpenUIMacros

let testMacros: [String: Macro.Type] = [
    "OpenUIComponent": OpenUIComponentMacro.self,
    "OpenUIModel": OpenUIModelMacro.self,
]

/// The source without the macro attributes (what an expansion that failed leaves).
func strippingMacroAttributes(_ source: String) -> String {
    source.split(separator: "\n", omittingEmptySubsequences: false).filter { line in
        let t = line.trimmingCharacters(in: .whitespaces)
        return !(t.hasPrefix("@OpenUIComponent") || t.hasPrefix("@OpenUIModel") || t == "@OpenUIAction" || t == "@OpenUIFunction"
                 || t.hasPrefix("@OpenUITool") || t.hasPrefix("@OpenUIName("))
    }.joined(separator: "\n")
}

final class ExpansionTests: XCTestCase {
    /// `@_OpenUIBody` (which `@OpenUIComponent` puts on `body`): the statements run inside
    /// `_OpenUIComponentBody`, with the element the value was made from.
    func testBodyDrawsAsTheElement() {
        assertMacroExpansion(
            """
            struct Rating: View {
                var value: Double
                @_OpenUIBody
                var body: some View {
                    let _ = print(value)
                    if value > 1 { Text("many") } else { Text("one") }
                }
            }
            """,
            expandedSource: """
            struct Rating: View {
                var value: Double
                var body: some View {
                    _OpenUIComponentBody(_openUIOwner) {
                            let _ = print(value)
                            if value > 1 {
                                Text("many")
                            } else {
                                Text("one")
                            }
                    }
                }
            }
            """,
            macros: ["_OpenUIBody": OpenUIBodyMacro.self])
    }

    func testRatingFullExpansion() {
        assertMacroExpansion(
            """
            /// Stars out of max.
            ///
            /// - Note: not sent to the model.
            @OpenUIComponent
            struct Rating: View {
                /// Filled stars.
                var value: Double
                var max: Int = 5
                var label: String?
                var onTap: OpenUIActionPlan?
                @State private var pressed = false
                private let spacing = 2.0
                var body: some View { Text("x") }
            }
            """,
            expandedSource: """
            /// Stars out of max.
            ///
            /// - Note: not sent to the model.
            struct Rating: View {
                /// Filled stars.
                var value: Double
                var max: Int = 5
                var label: String?
                var onTap: OpenUIActionPlan?
                @State private var pressed = false
                private let spacing = 2.0
                @_OpenUIBody
                var body: some View { Text("x") }

                nonisolated static let openUIComponent = OpenUIComponentDefinition._typedComponent(
                    Self.self,
                    name: "Rating",
                    description: "Stars out of max.",
                    props: [
                        OpenUIProp._typed(Double.self, "value", required: true, description: "Filled stars."),
                        OpenUIProp._typed(Int.self, "max", default: 5),
                        OpenUIProp._typed(String.self, "label"),
                        OpenUIProp._typed(OpenUIActionPlan.self, "onTap")
                    ]
                )

                nonisolated static var openUIComponentName: String {
                    "Rating"
                }

                @MainActor static func openUIMake(_ openUIContext: OpenUIComponentContext) -> Self? {
                    guard let __openUI_value = openUIContext._read(Double.self, "value") else {
                        return nil
                    }
                    let __openUI_max: Int = openUIContext._read(Int.self, "max") ?? 5
                    let __openUI_label = openUIContext._read(String.self, "label")
                    let __openUI_onTap = openUIContext._read(OpenUIActionPlan.self, "onTap")
                    var openUIMade = Self(value: __openUI_value, max: __openUI_max, label: __openUI_label, onTap: __openUI_onTap)
                    openUIMade._openUIOwner = openUIContext._owner
                    return openUIMade
                }

                var _openUIOwner: _OpenUIOwner? = nil
            }

            extension Rating: nonisolated OpenUIComponentType, nonisolated OpenUIPropValue {
                @MainActor init?(openUI openUIContext: OpenUIComponentContext) {
                    guard let openUIMade = Self.openUIMake(openUIContext) else {
                        return nil
                    }
                    self.init(value: openUIMade.value, max: openUIMade.max, label: openUIMade.label, onTap: openUIMade.onTap)
                    self = openUIMade
                }
            }
            """,
            macros: testMacros)
    }

    /// A property named with a keyword (`` `default` ``): the prop is "default", generated code
    /// keeps the backticks where Swift needs them.
    func testBacktickedPropertyName() {
        assertMacroExpansion(
            """
            @OpenUIModel(.inline)
            struct Choice {
                var `default`: String
                var label: String?
            }
            """,
            expandedSource: """

            struct Choice {
                var `default`: String
                var label: String?

                nonisolated static var openUIPropType: OpenUIPropType {
                    OpenUIPropType.object([
                        OpenUIProp._typed(String.self, "default", required: true),
                        OpenUIProp._typed(String.self, "label")
                    ])
                }

                @MainActor static func _openUIDecode(_ openUIValue: OpenUIValue, in openUIScope: OpenUIValueScope) -> Self? {
                    guard let openUIFields = OpenUIObjectFields(openUIValue, in: openUIScope) else {
                        return nil
                    }
                    guard let __openUI_default = openUIFields.read(String.self, "default") else {
                        return nil
                    }
                    let __openUI_label = openUIFields.read(String.self, "label")
                    return Self(default: __openUI_default, label: __openUI_label)
                }

                nonisolated static func openUIMake(_ openUIValue: OpenUIValue) -> Self? {
                    guard let openUIFields = OpenUIObjectValues(openUIValue) else {
                        return nil
                    }
                    guard let __openUI_default = openUIFields.read(String.self, "default") else {
                        return nil
                    }
                    let __openUI_label = openUIFields.read(String.self, "label")
                    return Self(default: __openUI_default, label: __openUI_label)
                }
            }

            extension Choice: nonisolated OpenUIPropValue {
                nonisolated init?(_openUIValue openUIValue: OpenUIValue) {
                    guard let openUIMade = Self.openUIMake(openUIValue) else {
                        return nil
                    }
                    self.init(default: openUIMade.`default`, label: openUIMade.label)
                    self = openUIMade
                }

                nonisolated var openUIValue: OpenUIValue {
                    OpenUIObjectValues.record([("default", `default`.openUIValue), ("label", label.openUIValue)])
                }
            }
            """,
            macros: testMacros)
    }

    /// An @OpenUIModel(.inline) struct is an object type: its fields are values, never "any children".
    func testObjectCannotHoldAnyChildren() {
        diagnostics("""
            /// One line.
            @OpenUIModel(.inline)
            struct Series {
                var name: String
                var tags: OpenUIChildren
            }
            """, [DiagnosticSpec(message: "`tags`: an @OpenUIModel(.inline) struct cannot hold any children; use a component type (`[FlightCard]`) or a union, or make it a named model (`@OpenUIModel struct`), which may hold children",
                                 line: 5, column: 15)])
    }

    // MARK: Diagnostics

    /// The diagnostics a struct produces: "line:column message".
    func diagnostics(_ source: String, _ expected: [DiagnosticSpec], file: StaticString = #filePath, line: UInt = #line) {
        assertMacroExpansion(source, expandedSource: strippingMacroAttributes(source), diagnostics: expected, macros: testMacros,
                             file: file, line: line)
    }

    let supported = "OpenUI props support String, Bool, Int, Double, Float, CGFloat, String and Int enums (OpenUIChoice), OpenUIValue, optionals, arrays and [String: T] records of these, @OpenUIComponent views, @OpenUIModel types (named models, inline objects and unions), OpenUIChildren, OpenUIChild, OpenUIActionPlan? and @OpenUIBinding"

    func testUnsupportedTypeNamesTheReplacement() {
        diagnostics("""
            @OpenUIComponent
            struct Due: View {
                var when: Date
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "`when`: `Date` is not supported — use String (an ISO date the view parses). " + supported, line: 3, column: 15)])
        diagnostics("""
            @OpenUIComponent
            struct Due: View {
                var tags: Set<String>
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "`tags`: `Set` is not supported — use an array. " + supported, line: 3, column: 15)])
        diagnostics("""
            @OpenUIComponent
            struct Chip: View {
                var action: OpenUIActionPlanValue?
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "`action`: an action prop is `OpenUIActionPlan?` (call it, or pass it to `@Environment(\\.openUITrigger)`). " + supported,
                                 line: 3, column: 17)])
    }

    /// A `body` in an extension would draw without the element's context: only a body inside the
    /// struct gets `@_OpenUIBody`, so the struct must declare it.
    func testBodyInAnExtensionIsAnError() {
        assertMacroExpansion("""
            @OpenUIComponent
            struct Badge: View {
                var label: String
            }
            """, expandedSource: """
            struct Badge: View {
                var label: String

                nonisolated static let openUIComponent = OpenUIComponentDefinition._typedComponent(
                    Self.self,
                    name: "Badge",
                    description: "",
                    props: [
                        OpenUIProp._typed(String.self, "label", required: true)
                    ]
                )

                nonisolated static var openUIComponentName: String {
                    "Badge"
                }

                @MainActor static func openUIMake(_ openUIContext: OpenUIComponentContext) -> Self? {
                    guard let __openUI_label = openUIContext._read(String.self, "label") else {
                        return nil
                    }
                    var openUIMade = Self(label: __openUI_label)
                    openUIMade._openUIOwner = openUIContext._owner
                    return openUIMade
                }

                var _openUIOwner: _OpenUIOwner? = nil
            }

            extension Badge: nonisolated OpenUIComponentType, nonisolated OpenUIPropValue {
                @MainActor init?(openUI openUIContext: OpenUIComponentContext) {
                    guard let openUIMade = Self.openUIMake(openUIContext) else {
                        return nil
                    }
                    self.init(label: openUIMade.label)
                    self = openUIMade
                }
            }
            """, diagnostics: [
                DiagnosticSpec(message: "declare `var body` inside the @OpenUIComponent struct, not in an extension; OpenUI wraps it", line: 2, column: 8),
            ], macros: testMacros)
    }

    /// `var a, b: String`: `a` has no type of its own, so the macro asks for one prop per `var`.
    func testSeveralPropsInOneVarAreAnError() {
        diagnostics("""
            @OpenUIComponent
            struct Pair: View {
                var a, b: String
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "declare one prop per `var` (`var a: T` on its own line): each prop's type is written after its name", line: 3, column: 9)])
    }

    func testMissingTypeHasAFixIt() {
        assertMacroExpansion("""
            @OpenUIComponent
            struct Rating: View {
                var max = 5
                var body: some View { Text("x") }
            }
            """, expandedSource: """
            struct Rating: View {
                var max = 5
                var body: some View { Text("x") }
            }
            """, diagnostics: [
                DiagnosticSpec(message: "write the type of prop `max` (`var max: Int = ...`): the model's schema is made from it", line: 3, column: 9,
                               fixIts: [FixItSpec(message: "add the type `Int`")]),
            ], macros: testMacros, applyFixIts: ["add the type `Int`"], fixedSource: """
            @OpenUIComponent
            struct Rating: View {
                var max: Int = 5
                var body: some View { Text("x") }
            }
            """)
    }

    /// Plain closures are never props: an action is `OpenUIActionPlan?`, children are `OpenUIChildren`.
    func testClosuresAreNotProps() {
        let message = { (name: String) in
            "`\(name)`: a closure is not a prop. An action is `var \(name): OpenUIActionPlan?` (call it, `\(name)?()`); children are `OpenUIChildren`"
        }
        diagnostics("""
            @OpenUIComponent
            struct Card: View {
                var onTap: (() -> Void)?
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: message("onTap"), line: 3, column: 16)])
        diagnostics("""
            @OpenUIComponent
            struct Card: View {
                var onPick: ((String) -> Void)?
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: message("onPick"), line: 3, column: 17)])
        diagnostics("""
            @OpenUIComponent
            struct Card: View {
                var content: () -> AnyView
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: message("content"), line: 3, column: 18)])
    }

    /// A property wrapper that needs a value but has none cannot be filled (the component is built
    /// from the model's props alone): an error that names the fix, not one in generated code.
    func testWrappedPropertyWithoutValueIsAnError() {
        let env = { (name: String, wrapper: String, type: String) in
            "`\(name)` is @\(wrapper) with no value, and a component is built from the model's props alone, so nothing passes it in: "
                + "read it from the environment (`@Environment(\(type).self)`, `@EnvironmentObject`) or give it a value"
        }
        diagnostics("""
            @OpenUIComponent
            struct Cart: View {
                @ObservedObject var store: CartStore
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: env("store", "ObservedObject", "CartStore"), line: 3, column: 25)])
        diagnostics("""
            @OpenUIComponent
            struct Cart: View {
                @Bindable var model: CartModel
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: env("model", "Bindable", "CartModel"), line: 3, column: 19)])
        diagnostics("""
            @OpenUIComponent
            struct Cart: View {
                @State var count: Int
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "`count` is @State with no value, and a component is built from the model's props alone, "
                                 + "so nothing passes it in: give it an initial value", line: 3, column: 16)])
        // Wrappers that need no value are the view's own state: only the other error is reported.
        diagnostics("""
            @OpenUIComponent
            struct Cart: View {
                @EnvironmentObject var store: CartStore
                @FocusState private var typing: Bool
                @Query var items: [Item]
                @Environment(CartModel.self) private var model
                var when: Date
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "`when`: `Date` is not supported — use String (an ISO date the view parses). " + supported, line: 7, column: 15)])
    }

    /// View-builder content is filled by the app, not the model: children are `OpenUIChildren`.
    func testViewBuilderContentIsAnError() {
        diagnostics("""
            @OpenUIComponent
            struct Panel<Content: View>: View {
                var title: String
                @ViewBuilder var content: Content
                var body: some View { content }
            }
            """, [DiagnosticSpec(message: "@OpenUIComponent cannot be generic: a component's children are `var content: OpenUIChildren` (any components), not @ViewBuilder content; use OpenUIChildren",
                                 line: 2, column: 8)])
        diagnostics("""
            @OpenUIComponent
            struct Panel: View {
                @ViewBuilder var content: AnyView
                var body: some View { content }
            }
            """, [DiagnosticSpec(message: "a component's children are `var content: OpenUIChildren` (any components), not @ViewBuilder content: use OpenUIChildren",
                                 line: 3, column: 5)])
    }

    /// A two-way prop is `@OpenUIBinding`: `@Binding` gets a fix-it.
    func testBindingBecomesOpenUIBinding() {
        assertMacroExpansion("""
            @OpenUIComponent
            struct Count: View {
                @Binding var count: Int
                var body: some View { Text("x") }
            }
            """, expandedSource: """
            struct Count: View {
                @Binding var count: Int
                var body: some View { Text("x") }
            }
            """, diagnostics: [
                DiagnosticSpec(message: "a two-way prop is `@OpenUIBinding var` (it carries the model's `$variable` or literal), not `@Binding`",
                               line: 3, column: 5, fixIts: [FixItSpec(message: "use @OpenUIBinding")]),
            ], macros: testMacros, applyFixIts: ["use @OpenUIBinding"], fixedSource: """
            @OpenUIComponent
            struct Count: View {
                @OpenUIBinding var count: Int
                var body: some View { Text("x") }
            }
            """)
    }

    func testStructShape() {
        diagnostics("""
            @OpenUIModel
            struct Series {
                @OpenUIBinding var value: Double
            }
            """, [DiagnosticSpec(message: "`value`: an @OpenUIModel struct has no state of its own, so it cannot hold an @OpenUIBinding", line: 3, column: 24)])
        diagnostics("""
            @OpenUIModel
            enum Rating: View {
            }
            """, [DiagnosticSpec(message: "a union needs at least one case", line: 2, column: 6)])
        diagnostics("""
            @OpenUIComponent
            struct Rating: View {
                var value: Double
                init(stars: Int) { value = Double(stars) }
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "@OpenUIComponent needs the memberwise initializer; move your init into an extension", line: 2, column: 8)])
    }

    func testPrivateAndConstants() {
        diagnostics("""
            @OpenUIComponent
            struct Rating: View {
                private var value: Double
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "`value` is private, so it is not a prop: give it an initial value (or make it internal to let the model set it)", line: 3, column: 17)])
        diagnostics("""
            @OpenUIComponent
            struct Rating: View {
                @OpenUIBinding private var value: Double
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "a prop cannot be private: remove `private` from `value`", line: 3, column: 32)])
        assertMacroExpansion("""
            @OpenUIComponent
            struct Rating: View {
                @OpenUIName("gap") let spacing = 8.0
                var body: some View { Text("x") }
            }
            """, expandedSource: """

            struct Rating: View {
                @OpenUIName("gap") let spacing = 8.0
                var body: some View { Text("x") }
            }
            """, diagnostics: [
                DiagnosticSpec(message: "@OpenUIName names a prop; `let spacing` has a value, so it is a constant: write `var` to let the model set it",
                               line: 3, column: 5),
            ], macros: testMacros)
    }

    /// Constants, lazy, computed and static members are not props, and the extension's initializer
    /// calls the memberwise initializer first (a `let` with a value may be set only once).
    func testConstantsAreNotProps() {
        assertMacroExpansion("""
            @OpenUIComponent
            struct Banner: View {
                var title: String
                let spacing = 8.0
                let gap: Double = 4
                private let padding = 2.0
                lazy var cache: [String] = []
                static let corner = 6.0
                var label: String { title }
                var body: some View { Text(title) }
            }
            """, expandedSource: """

            struct Banner: View {
                var title: String
                let spacing = 8.0
                let gap: Double = 4
                private let padding = 2.0
                lazy var cache: [String] = []
                static let corner = 6.0
                var label: String { title }
                @_OpenUIBody
                var body: some View { Text(title) }

                nonisolated static let openUIComponent = OpenUIComponentDefinition._typedComponent(
                    Self.self,
                    name: "Banner",
                    description: "",
                    props: [
                        OpenUIProp._typed(String.self, "title", required: true)
                    ]
                )

                nonisolated static var openUIComponentName: String {
                    "Banner"
                }

                @MainActor static func openUIMake(_ openUIContext: OpenUIComponentContext) -> Self? {
                    guard let __openUI_title = openUIContext._read(String.self, "title") else {
                        return nil
                    }
                    var openUIMade = Self(title: __openUI_title)
                    openUIMade._openUIOwner = openUIContext._owner
                    return openUIMade
                }

                var _openUIOwner: _OpenUIOwner? = nil
            }

            extension Banner: nonisolated OpenUIComponentType, nonisolated OpenUIPropValue {
                @MainActor init?(openUI openUIContext: OpenUIComponentContext) {
                    guard let openUIMade = Self.openUIMake(openUIContext) else {
                        return nil
                    }
                    self.init(title: openUIMade.title)
                    self = openUIMade
                }
            }
            """, macros: testMacros)
    }
}

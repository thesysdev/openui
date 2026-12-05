// Golden tests of the four kinds (README "The four kinds"): `@OpenUIModel struct` is a named model
// (a component with no view, read by its parent), `@OpenUIModel(.inline) struct` an object written
// inline, `@OpenUIModel enum` a union; and `@OpenUIName("name")` for a prop whose Swift name cannot
// be used. With their diagnostics.
import SwiftSyntax
import SwiftSyntaxMacros
import SwiftSyntaxMacrosTestSupport
import XCTest
@testable import OpenUIMacros

let kindMacros: [String: Macro.Type] = [
    "OpenUIComponent": OpenUIComponentMacro.self,
    "OpenUIModel": OpenUIModelMacro.self,
    "OpenUIAction": OpenUIActionMacro.self,
    "OpenUIName": OpenUINameMacro.self,
]

final class ModelKindsExpansionTests: XCTestCase {
    func diagnostics(_ source: String, _ expanded: String, _ expected: [DiagnosticSpec],
                     file: StaticString = #filePath, line: UInt = #line) {
        assertMacroExpansion(source, expandedSource: expanded, diagnostics: expected, macros: kindMacros, file: file, line: line)
    }

    /// A named model: the definition is a part (`_typedModel`), built from its element like a
    /// component, and it is a component type (`OpenUIComponentType`) for props and registration.
    func testNamedModel() {
        assertMacroExpansion("""
            /// One data series.
            @OpenUIModel
            struct Series {
                var name: String
                var values: [Double]
            }
            """, expandedSource: """
            /// One data series.
            struct Series {
                var name: String
                var values: [Double]

                nonisolated static let openUIComponent = OpenUIComponentDefinition._typedModel(
                    name: "Series",
                    description: "One data series.",
                    props: [
                        OpenUIProp._typed(String.self, "name", required: true),
                        OpenUIProp._typed([Double].self, "values", required: true)
                    ]
                )

                nonisolated static var openUIComponentName: String {
                    "Series"
                }

                @MainActor static func openUIMake(_ openUIContext: OpenUIComponentContext) -> Self? {
                    guard let __openUI_name = openUIContext._read(String.self, "name") else {
                        return nil
                    }
                    guard let __openUI_values = openUIContext._read([Double].self, "values") else {
                        return nil
                    }
                    let openUIMade = Self(name: __openUI_name, values: __openUI_values)
                    return openUIMade
                }
            }

            extension Series: nonisolated OpenUIComponentType, nonisolated OpenUIPropValue {
                @MainActor init?(openUI openUIContext: OpenUIComponentContext) {
                    guard let openUIMade = Self.openUIMake(openUIContext) else {
                        return nil
                    }
                    self.init(name: openUIMade.name, values: openUIMade.values)
                    self = openUIMade
                }
            }
            """, macros: kindMacros)
    }

    /// A named model may hold any children (react-ui TabItem's `content`).
    func testNamedModelHoldsChildren() {
        assertMacroExpansion("""
            @OpenUIModel
            struct TabItem {
                var label: String
                var content: OpenUIChildren
            }
            """, expandedSource: """
            struct TabItem {
                var label: String
                var content: OpenUIChildren

                nonisolated static let openUIComponent = OpenUIComponentDefinition._typedModel(
                    name: "TabItem",
                    description: "",
                    props: [
                        OpenUIProp._typed(String.self, "label", required: true),
                        OpenUIProp._typed(OpenUIChildren.self, "content", required: true)
                    ]
                )

                nonisolated static var openUIComponentName: String {
                    "TabItem"
                }

                @MainActor static func openUIMake(_ openUIContext: OpenUIComponentContext) -> Self? {
                    guard let __openUI_label = openUIContext._read(String.self, "label") else {
                        return nil
                    }
                    guard let __openUI_content = openUIContext._read(OpenUIChildren.self, "content") else {
                        return nil
                    }
                    let openUIMade = Self(label: __openUI_label, content: __openUI_content)
                    return openUIMade
                }
            }

            extension TabItem: nonisolated OpenUIComponentType, nonisolated OpenUIPropValue {
                @MainActor init?(openUI openUIContext: OpenUIComponentContext) {
                    guard let openUIMade = Self.openUIMake(openUIContext) else {
                        return nil
                    }
                    self.init(label: openUIMade.label, content: openUIMade.content)
                    self = openUIMade
                }
            }
            """, macros: kindMacros)
    }

    /// `.inline` is the object type; `OpenUIModelKind.inline` is the same.
    func testInlineObject() {
        assertMacroExpansion("""
            @OpenUIModel(OpenUIModelKind.inline)
            struct ImageRef {
                var src: String
            }
            """, expandedSource: """

            struct ImageRef {
                var src: String

                nonisolated static var openUIPropType: OpenUIPropType {
                    OpenUIPropType.object([
                        OpenUIProp._typed(String.self, "src", required: true)
                    ])
                }

                @MainActor static func _openUIDecode(_ openUIValue: OpenUIValue, in openUIScope: OpenUIValueScope) -> Self? {
                    guard let openUIFields = OpenUIObjectFields(openUIValue, in: openUIScope) else {
                        return nil
                    }
                    guard let __openUI_src = openUIFields.read(String.self, "src") else {
                        return nil
                    }
                    return Self(src: __openUI_src)
                }

                nonisolated static func openUIMake(_ openUIValue: OpenUIValue) -> Self? {
                    guard let openUIFields = OpenUIObjectValues(openUIValue) else {
                        return nil
                    }
                    guard let __openUI_src = openUIFields.read(String.self, "src") else {
                        return nil
                    }
                    return Self(src: __openUI_src)
                }
            }

            extension ImageRef: nonisolated OpenUIPropValue {
                nonisolated init?(_openUIValue openUIValue: OpenUIValue) {
                    guard let openUIMade = Self.openUIMake(openUIValue) else {
                        return nil
                    }
                    self.init(src: openUIMade.src)
                    self = openUIMade
                }

                nonisolated var openUIValue: OpenUIValue {
                    OpenUIObjectValues.record([("src", src.openUIValue)])
                }
            }
            """, macros: kindMacros)
    }

    /// An inline object or a union is written out in full wherever it is used: one that holds itself
    /// is reported (it would be infinite), not left to overflow the stack when its type is read.
    func testSelfReferenceDiagnostics() {
        diagnostics("""
            @OpenUIModel(.inline)
            struct Tree {
                var label: String
                var children: [Tree] = []
            }
            """, """
            struct Tree {
                var label: String
                var children: [Tree] = []
            }
            """, [DiagnosticSpec(message: "an inline object cannot hold itself (`children: [Tree]`): drop `.inline` to make `Tree` a named model, which is referred to by name",
                                 line: 4, column: 9)])
        diagnostics("""
            @OpenUIModel
            enum Node {
                case leaf(String)
                case list([Node])
            }
            """, """
            enum Node {
                case leaf(String)
                case list([Node])
            }
            """, [DiagnosticSpec(message: "case `list`: a union cannot hold itself; hold a component or a named model (@OpenUIModel struct) that holds it",
                                 line: 4, column: 15)])
    }

    /// A named model is referred to by name, so it may hold itself (a comment and its replies).
    func testNamedModelMayHoldItself() {
        diagnostics("""
            @OpenUIModel
            struct Comment {
                var text: String
                var replies: [Comment]
            }
            """, """
            struct Comment {
                var text: String
                var replies: [Comment]

                nonisolated static let openUIComponent = OpenUIComponentDefinition._typedModel(
                    name: "Comment",
                    description: "",
                    props: [
                        OpenUIProp._typed(String.self, "text", required: true),
                        OpenUIProp._typed([Comment].self, "replies", required: true)
                    ]
                )

                nonisolated static var openUIComponentName: String {
                    "Comment"
                }

                @MainActor static func openUIMake(_ openUIContext: OpenUIComponentContext) -> Self? {
                    guard let __openUI_text = openUIContext._read(String.self, "text") else {
                        return nil
                    }
                    guard let __openUI_replies = openUIContext._read([Comment].self, "replies") else {
                        return nil
                    }
                    let openUIMade = Self(text: __openUI_text, replies: __openUI_replies)
                    return openUIMade
                }
            }

            extension Comment: nonisolated OpenUIComponentType, nonisolated OpenUIPropValue {
                @MainActor init?(openUI openUIContext: OpenUIComponentContext) {
                    guard let openUIMade = Self.openUIMake(openUIContext) else {
                        return nil
                    }
                    self.init(text: openUIMade.text, replies: openUIMade.replies)
                    self = openUIMade
                }
            }
            """, [])
    }

    /// A default is copied into the spec (a `nonisolated static let`): a constant of the type, of
    /// another type, or a value made at run time is reported with what to write instead.
    func testNonConstantDefaultDiagnostics() {
        diagnostics("""
            @OpenUIModel(.inline)
            struct Gap {
                static let standard = 8.0
                var size: Double = Self.standard
            }
            """, """
            struct Gap {
                static let standard = 8.0
                var size: Double = Self.standard
            }
            """, [DiagnosticSpec(message: "`size`: the default `Self.standard` is copied into the spec the model reads, so it must be a constant written out: a literal (`8`, `\"Go\"`, `true`), an implicit member (`.large`) or an array of them; write the value itself (`= 8`, not `= Self.defaultSpacing`), and not a value made at run time (`UUID()`)", line: 4, column: 24)])
        diagnostics("""
            @OpenUIModel(.inline)
            struct Gap {
                var size: Double = Theme.spacing
            }
            """, """
            struct Gap {
                var size: Double = Theme.spacing
            }
            """, [DiagnosticSpec(message: "`size`: the default `Theme.spacing` is copied into the spec the model reads, so it must be a constant written out: a literal (`8`, `\"Go\"`, `true`), an implicit member (`.large`) or an array of them; write the value itself (`= 8`, not `= Self.defaultSpacing`), and not a value made at run time (`UUID()`)", line: 3, column: 24)])
        diagnostics("""
            @OpenUIModel(.inline)
            struct Row {
                var id: String = UUID().uuidString
            }
            """, """
            struct Row {
                var id: String = UUID().uuidString
            }
            """, [DiagnosticSpec(message: "`id`: the default `UUID().uuidString` is copied into the spec the model reads, so it must be a constant written out: a literal (`8`, `\"Go\"`, `true`), an implicit member (`.large`) or an array of them; write the value itself (`= 8`, not `= Self.defaultSpacing`), and not a value made at run time (`UUID()`)", line: 3, column: 22)])
        XCTAssertTrue(["8", "-1.5", "\"Go\"", "true", "nil", ".large", ".fixed(8)", "[1, 2]", "[:]", "[\"a\": .b]"].allSatisfy {
            PropReader.isConstant(ExprSyntax(stringLiteral: $0))
        })
    }

    func testModelDiagnostics() {
        diagnostics("""
            @OpenUIModel(.inline)
            enum Leading {
                case text(String)
            }
            """, """
            enum Leading {
                case text(String)
            }
            """, [DiagnosticSpec(message: "an @OpenUIModel enum is a union, written as its cases: drop `.inline`", line: 1, column: 1,
                                 fixIts: [FixItSpec(message: "use @OpenUIModel")])])
        diagnostics("""
            @OpenUIModel("Series")
            struct Series {
                var name: String
            }
            """, """
            struct Series {
                var name: String
            }
            """, [DiagnosticSpec(message: "@OpenUIModel takes no arguments (a named model) or `.inline` (an object written inline)",
                                 line: 1, column: 1)])
        diagnostics("""
            @OpenUIModel
            struct Series {
                var name: String
                var onTap: () -> Void
            }
            """, """
            struct Series {
                var name: String
                var onTap: () -> Void
            }
            """, [DiagnosticSpec(message: "`onTap`: a closure is not a field. An @OpenUIModel struct holds what the model writes: values, "
                                 + "@OpenUIModel types and component types", line: 4, column: 16)])
    }

    // MARK: @OpenUIName

    /// The prompt name is `body`; the Swift name `bodyText` is the label and the local.
    func testPromptName() {
        assertMacroExpansion("""
            @OpenUIComponent
            struct Note: View {
                var title: String
                @OpenUIName("body") var bodyText: String?
                var body: some View { Text(title) }
            }
            """, expandedSource: """

            struct Note: View {
                var title: String
                var bodyText: String?
                @_OpenUIBody
                var body: some View { Text(title) }

                nonisolated static let openUIComponent = OpenUIComponentDefinition._typedComponent(
                    Self.self,
                    name: "Note",
                    description: "",
                    props: [
                        OpenUIProp._typed(String.self, "title", required: true),
                        OpenUIProp._typed(String.self, "body")
                    ]
                )

                nonisolated static var openUIComponentName: String {
                    "Note"
                }

                @MainActor static func openUIMake(_ openUIContext: OpenUIComponentContext) -> Self? {
                    guard let __openUI_title = openUIContext._read(String.self, "title") else {
                        return nil
                    }
                    let __openUI_bodyText = openUIContext._read(String.self, "body")
                    var openUIMade = Self(title: __openUI_title, bodyText: __openUI_bodyText)
                    openUIMade._openUIOwner = openUIContext._owner
                    return openUIMade
                }

                var _openUIOwner: _OpenUIOwner? = nil
            }

            extension Note: nonisolated OpenUIComponentType, nonisolated OpenUIPropValue {
                @MainActor init?(openUI openUIContext: OpenUIComponentContext) {
                    guard let openUIMade = Self.openUIMake(openUIContext) else {
                        return nil
                    }
                    self.init(title: openUIMade.title, bodyText: openUIMade.bodyText)
                    self = openUIMade
                }
            }
            """, macros: kindMacros)
    }

    /// In an inline object the field name in the value is the prompt name too.
    func testPromptNameInAnInlineObject() {
        assertMacroExpansion("""
            @OpenUIModel(.inline)
            struct Item {
                @OpenUIName("body") var text: String
            }
            """, expandedSource: """

            struct Item {
                var text: String

                nonisolated static var openUIPropType: OpenUIPropType {
                    OpenUIPropType.object([
                        OpenUIProp._typed(String.self, "body", required: true)
                    ])
                }

                @MainActor static func _openUIDecode(_ openUIValue: OpenUIValue, in openUIScope: OpenUIValueScope) -> Self? {
                    guard let openUIFields = OpenUIObjectFields(openUIValue, in: openUIScope) else {
                        return nil
                    }
                    guard let __openUI_text = openUIFields.read(String.self, "body") else {
                        return nil
                    }
                    return Self(text: __openUI_text)
                }

                nonisolated static func openUIMake(_ openUIValue: OpenUIValue) -> Self? {
                    guard let openUIFields = OpenUIObjectValues(openUIValue) else {
                        return nil
                    }
                    guard let __openUI_text = openUIFields.read(String.self, "body") else {
                        return nil
                    }
                    return Self(text: __openUI_text)
                }
            }

            extension Item: nonisolated OpenUIPropValue {
                nonisolated init?(_openUIValue openUIValue: OpenUIValue) {
                    guard let openUIMade = Self.openUIMake(openUIValue) else {
                        return nil
                    }
                    self.init(text: openUIMade.text)
                    self = openUIMade
                }

                nonisolated var openUIValue: OpenUIValue {
                    OpenUIObjectValues.record([("body", text.openUIValue)])
                }
            }
            """, macros: kindMacros)
    }

    func testPromptNameDiagnostics() {
        // Only a name the model can write: a letter or _, then letters, digits or _.
        for bad in ["", " ", "my-prop", "1st", "two words", "body.text", "ü"] {
            diagnostics("""
                @OpenUIComponent
                struct Note: View {
                    @OpenUIName("\(bad)") var bodyText: String?
                    var body: some View { Text("") }
                }
                """, """
                struct Note: View {
                    var bodyText: String?
                    var body: some View { Text("") }
                }
                """, [DiagnosticSpec(message: "@OpenUIName takes the name as a string literal that is a name the model can write: "
                                     + "a letter or _, then letters, digits or _ (`@OpenUIName(\"body\")`)", line: 3, column: 5)])
        }
        diagnostics("""
            @OpenUIComponent
            struct Note: View {
                var title: String
                @OpenUIName("title") var heading: String?
                var body: some View { Text("") }
            }
            """, """
            struct Note: View {
                var title: String
                var heading: String?
                var body: some View { Text("") }
            }
            """, [DiagnosticSpec(message: "two props are named `title`: each prop needs its own name", line: 4, column: 5)])
        diagnostics("""
            @OpenUIComponent
            struct Note: View {
                @OpenUIName("body") @State var text = ""
                var body: some View { Text("") }
            }
            """, """
            struct Note: View {
                @State var text = ""
                var body: some View { Text("") }
            }
            """, [DiagnosticSpec(message: "@OpenUIName names a prop; a wrapped property (@State) is the view's own state, not a prop",
                                 line: 3, column: 5)])
        diagnostics("""
            @OpenUIAction
            struct Share {
                var text: String
                @OpenUIName("text") var other: String
            }
            """, """
            struct Share {
                var text: String
                var other: String
            }
            """, [DiagnosticSpec(message: "two props are named `text`: each prop needs its own name", line: 4, column: 5)])
        diagnostics("""
            struct Plain {
                @OpenUIName("body") var text: String
            }
            """, """
            struct Plain {
                var text: String
            }
            """, [DiagnosticSpec(message: "@OpenUIName on a property names a prop of an @OpenUIComponent, @OpenUIModel, @OpenUIAction, @OpenUIFunction or @OpenUITool struct; nothing reads it here",
                                 line: 2, column: 5)])
    }

    // MARK: @OpenUIName on types

    /// A named union and a named choice: the prompt prints the name (`OpenUIPropType.named`); a
    /// choice gets `openUITypeName`; a union with a scalar case can be a binding (`openUIEmpty`).
    func testNamedTypes() {
        assertMacroExpansion("""
            @OpenUIName("Length")
            @OpenUIModel
            enum Length { case number(Double); case text(String) }
            @OpenUIName("Color")
            @OpenUIModel
            enum Shade: String, OpenUIChoice { case red, blue }
            """, expandedSource: """

            enum Length { case number(Double); case text(String) 

                nonisolated static var openUIPropType: OpenUIPropType {
                    OpenUIPropType.named("Length", OpenUIPropType.union(flattening: [Double.openUIPropType, String.openUIPropType]))
                }

                @MainActor static func _openUIDecode(_ openUIValue: OpenUIValue, in openUIScope: OpenUIValueScope) -> Self? {
                    if let v = Double._openUIDecode(openUIValue, in: openUIScope) {
                        return .number(v)
                    }
                    if let v = String._openUIDecode(openUIValue, in: openUIScope) {
                        return .text(v)
                    }
                    switch openUIValue.kind {
                    case .number, .bool:
                        return .text(openUIValue.displayString)
                    default:
                        break
                    }
                    return nil
                }

                nonisolated init?(_openUIValue openUIValue: OpenUIValue) {
                    if let v = Double(_openUIValue: openUIValue) {
                        self = .number(v)
                        return
                    }
                    if let v = String(_openUIValue: openUIValue) {
                        self = .text(v)
                        return
                    }
                    return nil
                }

                nonisolated var openUIValue: OpenUIValue {
                    switch self {
                    case .number(let v):
                        return v.openUIValue
                    case .text(let v):
                        return v.openUIValue
                    }
                }
            }
            enum Shade: String, OpenUIChoice { case red, blue 

                nonisolated static var openUITypeName: String? {
                    "Color"
                }
            }

            extension Length: nonisolated OpenUIPropValue, nonisolated OpenUIBindable {
                nonisolated static var openUIEmpty: Self {
                    .number((Double).openUIEmpty)
                }
            }
            """, macros: kindMacros)
    }

    func testNameDiagnostics() {
        diagnostics("""
            @OpenUIName("my-type")
            struct Plain {}
            """, """
            struct Plain {}
            """, [DiagnosticSpec(message: "@OpenUIName takes the name as a string literal that is a name the model can write: "
                                 + "a letter or _, then letters, digits or _ (`@OpenUIName(\"body\")`)", line: 1, column: 1)])
        diagnostics("""
            @OpenUIName("Color")
            enum Shade: String, OpenUIChoice { case red, blue }
            """, """
            enum Shade: String, OpenUIChoice { case red, blue\u{20}
            }
            """, [DiagnosticSpec(message: "@OpenUIName names an @OpenUIComponent, @OpenUIModel, @OpenUIAction, @OpenUIFunction or @OpenUITool type; add @OpenUIModel "
                                 + "(on a choice enum it writes the name into the type)", line: 1, column: 1)])
        diagnostics("""
            enum Cabin: String, OpenUIChoice {
                @OpenUIName("premium-economy") case premiumEconomy
            }
            """, """
            enum Cabin: String, OpenUIChoice {
                case premiumEconomy
            }
            """, [DiagnosticSpec(message: "a choice's wire value is the case's raw value: `case premiumEconomy = \"premium-economy\"`, "
                                 + "not @OpenUIName", line: 2, column: 5)])
    }
}

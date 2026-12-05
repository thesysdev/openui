// Golden tests of the DevX shapes (README "Components", "Unions and object types", "Two-way
// values", "Tools"): `@OpenUIModel` unions, `@OpenUIBinding` props, `@OpenUIAction`,
// `@OpenUIFunction` and `@OpenUITool`, and their diagnostics.
import SwiftSyntaxMacros
import SwiftSyntaxMacrosTestSupport
import XCTest
@testable import OpenUIMacros

let devxMacros: [String: Macro.Type] = [
    "OpenUIComponent": OpenUIComponentMacro.self,
    "OpenUIModel": OpenUIModelMacro.self,
    "OpenUIAction": OpenUIActionMacro.self,
    "OpenUIFunction": OpenUIFunctionMacro.self,
    "OpenUITool": OpenUIToolMacro.self,
    "OpenUIName": OpenUINameMacro.self,
]

final class DevXExpansionTests: XCTestCase {
    func expand(_ source: String, _ expanded: String, file: StaticString = #filePath, line: UInt = #line) {
        assertMacroExpansion(source, expandedSource: expanded, macros: devxMacros, file: file, line: line)
    }

    // MARK: Unions

    /// A union of components: decoded case by case in order; a case holding a union is flattened
    /// by `.union(flattening:)`. No body is generated (draw the case with `switch`).
    func testUnionOfComponents() {
        expand("""
            @OpenUIModel
            enum Media: View {
                case photo(Photo)
                case note(Note)
            }
            """, """

            enum Media: View {
                case photo(Photo)
                case note(Note)

                nonisolated static var openUIPropType: OpenUIPropType {
                    OpenUIPropType.union(flattening: [Photo.openUIPropType, Note.openUIPropType])
                }

                @MainActor static func _openUIDecode(_ openUIValue: OpenUIValue, in openUIScope: OpenUIValueScope) -> Self? {
                    if let v = Photo._openUIDecode(openUIValue, in: openUIScope) {
                        return .photo(v)
                    }
                    if let v = Note._openUIDecode(openUIValue, in: openUIScope) {
                        return .note(v)
                    }
                    return nil
                }

                nonisolated init?(_openUIValue openUIValue: OpenUIValue) {
                    if let v = Photo(_openUIValue: openUIValue) {
                        self = .photo(v)
                        return
                    }
                    if let v = Note(_openUIValue: openUIValue) {
                        self = .note(v)
                        return
                    }
                    return nil
                }

                nonisolated var openUIValue: OpenUIValue {
                    switch self {
                    case .photo(let v):
                        return v.openUIValue
                    case .note(let v):
                        return v.openUIValue
                    }
                }
            }

            extension Media: nonisolated OpenUIPropValue {
            }
            """)
    }

    /// A public union of values.
    func testUnionOfValues() {
        expand("""
            @OpenUIModel
            public enum Amount {
                case value(Double)
                case label(String)
            }
            """, """

            public enum Amount {
                case value(Double)
                case label(String)

                nonisolated public static var openUIPropType: OpenUIPropType {
                    OpenUIPropType.union(flattening: [Double.openUIPropType, String.openUIPropType])
                }

                @MainActor public static func _openUIDecode(_ openUIValue: OpenUIValue, in openUIScope: OpenUIValueScope) -> Self? {
                    if let v = Double._openUIDecode(openUIValue, in: openUIScope) {
                        return .value(v)
                    }
                    if let v = String._openUIDecode(openUIValue, in: openUIScope) {
                        return .label(v)
                    }
                    switch openUIValue.kind {
                    case .number, .bool:
                        return .label(openUIValue.displayString)
                    default:
                        break
                    }
                    return nil
                }

                nonisolated public init?(_openUIValue openUIValue: OpenUIValue) {
                    if let v = Double(_openUIValue: openUIValue) {
                        self = .value(v)
                        return
                    }
                    if let v = String(_openUIValue: openUIValue) {
                        self = .label(v)
                        return
                    }
                    return nil
                }

                nonisolated public var openUIValue: OpenUIValue {
                    switch self {
                    case .value(let v):
                        return v.openUIValue
                    case .label(let v):
                        return v.openUIValue
                    }
                }
            }

            extension Amount: nonisolated OpenUIPropValue, nonisolated OpenUIBindable {
                nonisolated public static var openUIEmpty: Self {
                    .value((Double).openUIEmpty)
                }
            }
            """)
    }

    // MARK: Two-way props

    /// `@OpenUIBinding`: required without `?`, optional with it (an initial value needs `?`); the memberwise
    /// initializer gets the empty value, then the element's binding is set.
    func testTwoWayProps() {
        expand("""
            /// Pick a seat.
            @OpenUIComponent
            struct SeatPicker: View {
                var name: String
                var rules: OpenUIRules?
                @OpenUIBinding var count: Int
                @OpenUIBinding var value: String?
                @OpenUIBinding var level: Double? = 0.5
                var body: some View { Text("x") }
            }
            """, """
            /// Pick a seat.
            struct SeatPicker: View {
                var name: String
                var rules: OpenUIRules?
                @OpenUIBinding var count: Int
                @OpenUIBinding var value: String?
                @OpenUIBinding var level: Double? = 0.5
                @_OpenUIBody
                var body: some View { Text("x") }

                nonisolated static let openUIComponent = OpenUIComponentDefinition._typedComponent(
                    Self.self,
                    name: "SeatPicker",
                    description: "Pick a seat.",
                    props: [
                        OpenUIProp._typed(String.self, "name", required: true),
                        OpenUIProp._typed(OpenUIRules.self, "rules"),
                        OpenUIProp._typed(Int.self, "count", required: true, bindable: true),
                        OpenUIProp._typed(String?.self, "value", bindable: true),
                        OpenUIProp._typed(Double?.self, "level", default: 0.5, bindable: true)
                    ]
                )

                nonisolated static var openUIComponentName: String {
                    "SeatPicker"
                }

                @MainActor static func openUIMake(_ openUIContext: OpenUIComponentContext) -> Self? {
                    guard let __openUI_name = openUIContext._read(String.self, "name") else {
                        return nil
                    }
                    let __openUI_rules = openUIContext._read(OpenUIRules.self, "rules")
                    let __openUI_count = openUIContext._openUIBinding(Int.self, "count")
                    let __openUI_value = openUIContext._openUIBinding(String?.self, "value")
                    let __openUI_level = openUIContext._openUIBinding(Double?.self, "level", default: 0.5)
                    var openUIMade = Self(name: __openUI_name, rules: __openUI_rules, count: (Int).openUIEmpty, value: (String?).openUIEmpty, level: (Double?).openUIEmpty)
                    openUIMade._count = __openUI_count
                    openUIMade._value = __openUI_value
                    openUIMade._level = __openUI_level
                    openUIMade._openUIOwner = openUIContext._owner
                    return openUIMade
                }

                var _openUIOwner: _OpenUIOwner? = nil
            }

            extension SeatPicker: nonisolated OpenUIComponentType, nonisolated OpenUIPropValue {
                @MainActor init?(openUI openUIContext: OpenUIComponentContext) {
                    guard let openUIMade = Self.openUIMake(openUIContext) else {
                        return nil
                    }
                    self.init(name: openUIMade.name, rules: openUIMade.rules, count: .openUIEmpty, value: .openUIEmpty, level: .openUIEmpty)
                    self = openUIMade
                }
            }
            """)
    }

    // MARK: Actions, functions, tools

    func testLibraryAction() {
        expand("""
            /// Copy a text.
            @OpenUIAction
            public struct CopyText {
                var text: String
                var times: Int = 1
            }
            """, """
            /// Copy a text.
            public struct CopyText {
                var text: String
                var times: Int = 1

                nonisolated public static let openUIAction = OpenUIActionDefinition(
                    name: "CopyText",
                    description: "Copy a text.",
                    params: [
                        OpenUIProp._typed(String.self, "text", required: true),
                        OpenUIProp._typed(Int.self, "times", default: 1)
                    ]
                )

                nonisolated static func openUIMake(_ openUIParams: OpenUIValue) -> Self? {
                    let openUIArguments = OpenUIObjectValues(value: openUIParams)
                    guard let __openUI_text = openUIArguments.read(String.self, "text") else {
                        return nil
                    }
                    let __openUI_times: Int = openUIArguments.read(Int.self, "times") ?? 1
                    return Self(text: __openUI_text, times: __openUI_times)
                }
            }

            extension CopyText: nonisolated OpenUIActionType {
                nonisolated public init?(openUIParams: OpenUIValue) {
                    guard let openUIMade = Self.openUIMake(openUIParams) else {
                        return nil
                    }
                    self.init(text: openUIMade.text, times: openUIMade.times)
                    self = openUIMade
                }
            }
            """)
    }

    func testLibraryFunction() {
        expand("""
            /// Half of a value.
            @OpenUIFunction
            struct Half {
                var value: Double
                func callAsFunction() throws -> Double { value / 2 }
            }
            """, """
            /// Half of a value.
            struct Half {
                var value: Double
                func callAsFunction() throws -> Double { value / 2 }

                nonisolated static let openUIFunction = OpenUIFunctionDefinition(
                    name: "Half",
                    description: "Half of a value.",
                    params: [
                        OpenUIProp._typed(Double.self, "value", required: true)
                    ],
                    returns: (Double).self
                ) { openUIArguments in
                    guard let __openUI_value = openUIArguments.read(Double.self, "value") else {
                        return nil
                    }
                    return try Self(value: __openUI_value)()
                }
            }

            extension Half: nonisolated OpenUIFunctionType {
            }
            """)
    }

    /// A tool: snake_case name, the result type in the body (where nested types are in scope).
    func testTool() {
        expand("""
            /// Search flights.
            @OpenUITool(returns: [Flight].self)
            public struct SearchFlights {
                var from: String
                var date: String?
            }
            """, """
            /// Search flights.
            public struct SearchFlights {
                var from: String
                var date: String?

                public typealias OpenUIResult = [Flight]

                nonisolated public static let openUITool = OpenUIToolDefinition(
                    name: "search_flights",
                    description: "Search flights.",
                    params: [
                        OpenUIProp._typed(String.self, "from", required: true),
                        OpenUIProp._typed(String.self, "date")
                    ],
                    returns: ([Flight]).self
                )

                nonisolated static func openUIMake(_ openUIParams: OpenUIValue) -> Self? {
                    let openUIArguments = OpenUIObjectValues(value: openUIParams)
                    guard let __openUI_from = openUIArguments.read(String.self, "from") else {
                        return nil
                    }
                    let __openUI_date = openUIArguments.read(String.self, "date")
                    return Self(from: __openUI_from, date: __openUI_date)
                }
            }

            extension SearchFlights: nonisolated OpenUIToolType {
                nonisolated public init?(openUIParams: OpenUIValue) {
                    guard let openUIMade = Self.openUIMake(openUIParams) else {
                        return nil
                    }
                    self.init(from: openUIMade.from, date: openUIMade.date)
                    self = openUIMade
                }
            }
            """)
    }

    /// A tool named by `@OpenUIName`, with no arguments or result.
    func testToolWithNameAndNoResult() {
        expand("""
            @OpenUIName("empty_cart")
            @OpenUITool
            struct ClearCart {}
            """, """
            struct ClearCart {

                typealias OpenUIResult = OpenUINoResult

                nonisolated static let openUITool = OpenUIToolDefinition(
                    name: "empty_cart",
                    description: "",
                    params: [

                    ],
                    returns: (OpenUINoResult).self
                )

                nonisolated static func openUIMake(_ openUIParams: OpenUIValue) -> Self? {
                    return Self()
                }
            }

            extension ClearCart: nonisolated OpenUIToolType {
                nonisolated init?(openUIParams: OpenUIValue) {
                    guard let openUIMade = Self.openUIMake(openUIParams) else {
                        return nil
                    }
                    self.init()
                    self = openUIMade
                }
            }
            """)
    }

    func testSnakeCaseNames() {
        XCTAssertEqual(snakeCase("SearchFlights"), "search_flights")
        XCTAssertEqual(snakeCase("GetURLPreview"), "get_url_preview")
        XCTAssertEqual(snakeCase("HTTPServer2"), "http_server2")
        XCTAssertEqual(snakeCase("Ping"), "ping")
        XCTAssertEqual(snakeCase("LogOut"), "log_out")
    }

    func testToolArguments() {
        diagnostics("""
            @OpenUITool(returns: [Flight])
            struct SearchFlights {
                var from: String
            }
            """, [DiagnosticSpec(message: "write the result type as `returns: Type.self` (`returns: [Flight].self`)", line: 1, column: 22)])
        diagnostics("""
            @OpenUITool
            struct SearchFlights {
                @OpenUIBinding var from: String
            }
            """, [DiagnosticSpec(message: "`from`: a library action, function or tool has no state of its own, so it cannot hold an @OpenUIBinding",
                                 line: 3, column: 24)])
    }

    // MARK: Diagnostics

    /// The diagnostics a declaration produces; the expansion leaves the source without the macro.
    func diagnostics(_ source: String, _ expected: [DiagnosticSpec], file: StaticString = #filePath, line: UInt = #line) {
        assertMacroExpansion(source, expandedSource: strippingMacroAttributes(source), diagnostics: expected, macros: devxMacros, file: file, line: line)
    }

    /// A binding is optional for the model only when its type is optional: an initial value on a
    /// non-optional type is an error that names the fix (`T?`).
    func testBindingInitialValueNeedsAnOptionalType() {
        diagnostics("""
            @OpenUIComponent
            struct Stars: View {
                @OpenUIBinding var count: Int = 3
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "`count`: an @OpenUIBinding is optional for the model only when its type is optional; "
                                 + "write `@OpenUIBinding var count: Int? = 3`, or drop `= 3` to make it required", line: 3, column: 31)])
    }

    /// The closure diagnostic names what the owner takes.
    func testClosureDiagnosticPerOwner() {
        diagnostics("""
            @OpenUIModel
            struct Place {
                var onTap: () -> Void
            }
            """, [DiagnosticSpec(message: "`onTap`: a closure is not a field. An @OpenUIModel struct holds what the model writes: values, "
                                 + "@OpenUIModel types and component types", line: 3, column: 16)])
        for macro in ["@OpenUIAction", "@OpenUIFunction", "@OpenUITool"] {
            diagnostics("""
                /// Does it.
                \(macro)
                struct DoIt {
                    var done: () -> Void
                }
                """, [DiagnosticSpec(message: "`done`: a closure is not a param. A library action, function or tool takes data the model "
                                     + "writes: values and @OpenUIModel types", line: 4, column: 15)])
        }
    }

    func testModelRejectsSwiftUIBinding() {
        diagnostics("""
            @OpenUIModel
            struct Place {
                @Binding var city: String
            }
            """, [DiagnosticSpec(message: "a two-way prop is `@OpenUIBinding var` (it carries the model's `$variable` or literal), not `@Binding`",
                                 line: 3, column: 5, fixIts: [FixItSpec(message: "use @OpenUIBinding")])])
    }

    func testUnionShapes() {
        diagnostics("""
            @OpenUIModel
            enum Media {
                case tap(() -> Void)
            }
            """, [DiagnosticSpec(message: "case `tap`: a closure is not a value the model can write", line: 3, column: 14)])
        diagnostics("""
            @OpenUIModel
            enum Media {
                case pair(Photo, Note)
            }
            """, [DiagnosticSpec(message: "each case of a union holds one value of its type: `case pair(Pair)`", line: 3, column: 10)])
        diagnostics("""
            @OpenUIModel
            enum Tone: String {
                case good
            }
            """, [DiagnosticSpec(message: "a String enum is a choice, not a union: drop @OpenUIModel and conform it to OpenUIChoice (or name it with @OpenUIName)",
                                 line: 2, column: 6)])
    }

    /// `@OpenUIComponent` is for views: on data (a struct that is not a View, an enum) it is an
    /// error whose fix-it writes `@OpenUIModel`; `@OpenUIModel` on a View points back.
    func testComponentAndModelPointToEachOther() {
        assertMacroExpansion("""
            @OpenUIComponent
            struct Place {
                var city: String
            }
            """, expandedSource: """
            struct Place {
                var city: String
            }
            """, diagnostics: [
                DiagnosticSpec(message: "@OpenUIComponent is for views; `Place` is not a View, so it is data: use @OpenUIModel",
                               line: 1, column: 1, fixIts: [FixItSpec(message: "use @OpenUIModel")]),
            ], macros: devxMacros, applyFixIts: ["use @OpenUIModel"], fixedSource: """
            @OpenUIModel
            struct Place {
                var city: String
            }
            """)
        assertMacroExpansion("""
            @OpenUIComponent
            enum Media {
                case photo(Photo)
            }
            """, expandedSource: """
            enum Media {
                case photo(Photo)
            }
            """, diagnostics: [
                DiagnosticSpec(message: "@OpenUIComponent is for views; an enum is a union (data): use @OpenUIModel",
                               line: 1, column: 1, fixIts: [FixItSpec(message: "use @OpenUIModel")]),
            ], macros: devxMacros, applyFixIts: ["use @OpenUIModel"], fixedSource: """
            @OpenUIModel
            enum Media {
                case photo(Photo)
            }
            """)
        diagnostics("""
            @OpenUIModel
            struct Photo: View {
                var url: String
                var body: some View { Text(url) }
            }
            """, [DiagnosticSpec(message: "@OpenUIModel is for data; `Photo` is a View, so it is a component: use @OpenUIComponent",
                                 line: 1, column: 1, fixIts: [FixItSpec(message: "use @OpenUIComponent")])])
    }

    /// Tuples are not prop types anywhere: they cannot be Equatable.
    func testTuplesAreErrors() {
        let message = "use an @OpenUIModel(.inline) struct (tuples cannot be Equatable, so views holding them re-render on every streamed token)"
        diagnostics("""
            @OpenUIComponent
            struct Tag: View {
                var badge: (key: String, label: String?)?
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "`badge`: " + message, line: 3, column: 16)])
        diagnostics("""
            @OpenUIModel
            struct Trip {
                var legs: [(from: String, to: String)]
            }
            """, [DiagnosticSpec(message: "`legs`: " + message, line: 3, column: 15)])
        diagnostics("""
            @OpenUIModel
            enum Pair {
                case both((Int, Int))
            }
            """, [DiagnosticSpec(message: "case `both`: " + message, line: 3, column: 15)])
        diagnostics("""
            @OpenUIAction
            struct Pin {
                var at: (x: Double, y: Double)
            }
            """, [DiagnosticSpec(message: "`at`: " + message, line: 3, column: 13)])
    }

    func testCallNames() {
        diagnostics("""
            @OpenUIFunction
            struct Sum {
                var a: Double
                func callAsFunction() -> Double { a }
            }
            """, [DiagnosticSpec(message: "`Sum` is a built-in of OpenUI Lang (@Sum); give the function another name", line: 2, column: 8)])
        diagnostics("""
            @OpenUIAction
            struct copyText {
                var text: String
            }
            """, [DiagnosticSpec(message: "the model calls a library action by its name in PascalCase: rename `copyText` to `CopyText`",
                                 line: 2, column: 8)])
    }

    /// `@OpenUIName` names an action or function: the name the model calls, checked like a type's.
    func testRenamedActionAndFunction() {
        expand("""
            /// The range from a to b.
            @OpenUIName("Range")
            @OpenUIFunction
            struct RangeOf {
                var a: Double
                func callAsFunction() -> Double { a }
            }
            """, """
            /// The range from a to b.
            struct RangeOf {
                var a: Double
                func callAsFunction() -> Double { a }

                nonisolated static let openUIFunction = OpenUIFunctionDefinition(
                    name: "Range",
                    description: "The range from a to b.",
                    params: [
                        OpenUIProp._typed(Double.self, "a", required: true)
                    ],
                    returns: (Double).self
                ) { openUIArguments in
                    guard let __openUI_a = openUIArguments.read(Double.self, "a") else {
                        return nil
                    }
                    return Self(a: __openUI_a)()
                }
            }

            extension RangeOf: nonisolated OpenUIFunctionType {
            }
            """)
        expand("""
            @OpenUIName("Toggle")
            @OpenUIAction
            struct ToggleAction {}
            """, """
            struct ToggleAction {

                nonisolated static let openUIAction = OpenUIActionDefinition(
                    name: "Toggle",
                    description: "",
                    params: [

                    ]
                )

                nonisolated static func openUIMake(_ openUIParams: OpenUIValue) -> Self? {
                    return Self()
                }
            }

            extension ToggleAction: nonisolated OpenUIActionType {
                nonisolated init?(openUIParams: OpenUIValue) {
                    guard let openUIMade = Self.openUIMake(openUIParams) else {
                        return nil
                    }
                    self.init()
                    self = openUIMade
                }
            }
            """)
        diagnostics("""
            @OpenUIName("range")
            @OpenUIFunction
            struct RangeOf {
                var a: Double
                func callAsFunction() -> Double { a }
            }
            """, [DiagnosticSpec(message: "the model calls a library function by its name in PascalCase: `@OpenUIName(\"Range\")`",
                                 line: 1, column: 1)])
        diagnostics("""
            @OpenUIName("Sum")
            @OpenUIAction
            struct Total {}
            """, [DiagnosticSpec(message: "`Sum` is a built-in of OpenUI Lang (@Sum); give the action another name", line: 1, column: 1)])
        diagnostics("""
            @OpenUIName("my-range")
            @OpenUIFunction
            struct RangeOf {
                var a: Double
                func callAsFunction() -> Double { a }
            }
            """, [DiagnosticSpec(message: "@OpenUIName takes the name as a string literal that is a name the model can write: "
                                 + "a letter or _, then letters, digits or _ (`@OpenUIName(\"body\")`)", line: 1, column: 1)])
    }

    /// A tool's `@OpenUIName` replaces the snake_case name; it may hold `.` and `-`, not spaces.
    func testRenamedTool() {
        expand("""
            @OpenUIName("flights.search-v2")
            @OpenUITool
            struct SearchFlights {}
            """, """
            struct SearchFlights {

                typealias OpenUIResult = OpenUINoResult

                nonisolated static let openUITool = OpenUIToolDefinition(
                    name: "flights.search-v2",
                    description: "",
                    params: [

                    ],
                    returns: (OpenUINoResult).self
                )

                nonisolated static func openUIMake(_ openUIParams: OpenUIValue) -> Self? {
                    return Self()
                }
            }

            extension SearchFlights: nonisolated OpenUIToolType {
                nonisolated init?(openUIParams: OpenUIValue) {
                    guard let openUIMade = Self.openUIMake(openUIParams) else {
                        return nil
                    }
                    self.init()
                    self = openUIMade
                }
            }
            """)
        diagnostics("""
            @OpenUIName("find flights")
            @OpenUITool
            struct SearchFlights {}
            """, [DiagnosticSpec(message: "@OpenUIName on a tool takes its name as a string literal of letters, digits, `_`, `.` or `-` "
                                 + "(`@OpenUIName(\"find_flights\")`)", line: 1, column: 1)])
    }

    func testFunctionResult() {
        diagnostics("""
            @OpenUIFunction
            struct Percent {
                var part: Double
            }
            """, [DiagnosticSpec(message: "declare the function's result as `func callAsFunction() -> Result` (no parameters: the stored properties are the params)",
                                 line: 2, column: 8)])
        diagnostics("""
            @OpenUIFunction
            struct Percent {
                var part: Double
                func callAsFunction() async -> Double { part }
            }
            """, [DiagnosticSpec(message: "a library function runs while the program is evaluated: `callAsFunction()` cannot be async",
                                 line: 4, column: 10)])
    }

    // MARK: Names the macros generate

    /// A declaration with the name of a member a macro adds is reported on the declaration, not as
    /// Swift's "invalid redeclaration" inside the expansion.
    func testGeneratedMemberNamesAreReserved() {
        diagnostics("""
            @OpenUIComponent
            struct Rating: View {
                var value: Double
                static let openUIComponent = 1
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "`openUIComponent` is reserved by @OpenUIComponent; rename the property", line: 4, column: 16)])
        diagnostics("""
            @OpenUIComponent
            struct Rating: View {
                var _openUIOwner: String
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "`_openUIOwner` is reserved by @OpenUIComponent; rename the property", line: 3, column: 9)])
        diagnostics("""
            @OpenUIComponent
            struct Rating: View {
                @State var openUIOwner = 1
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "`@State var openUIOwner` stores its value as `_openUIOwner`, which is reserved by @OpenUIComponent; "
                                 + "rename the property", line: 3, column: 16)])
        diagnostics("""
            @OpenUIModel
            struct Series {
                var name: String
                static var openUIComponentName = "S"
            }
            """, [DiagnosticSpec(message: "`openUIComponentName` is reserved by @OpenUIModel; rename the property", line: 4, column: 16)])
        diagnostics("""
            @OpenUIModel(.inline)
            struct Size {
                var openUIValue: Double
            }
            """, [DiagnosticSpec(message: "`openUIValue` is reserved by @OpenUIModel(.inline); rename the property", line: 3, column: 9)])
        diagnostics("""
            @OpenUIModel(.inline)
            struct Size {
                var width: Double
                static var openUIPropType = 0
            }
            """, [DiagnosticSpec(message: "`openUIPropType` is reserved by @OpenUIModel(.inline); rename the property", line: 4, column: 16)])
        diagnostics("""
            @OpenUIModel
            enum Media {
                case photo(Photo)
                var openUIValue: Int { 0 }
            }
            """, [DiagnosticSpec(message: "`openUIValue` is reserved by @OpenUIModel; rename the property", line: 4, column: 9)])
        diagnostics("""
            @OpenUIName("Tier")
            @OpenUIModel
            enum Tier: String {
                case basic
                static let openUITypeName = "T"
            }
            """, [DiagnosticSpec(message: "`openUITypeName` is reserved by @OpenUIModel; rename the property", line: 5, column: 16)])
        diagnostics("""
            @OpenUIAction
            struct CopyText {
                var text: String
                static let openUIAction = 1
            }
            """, [DiagnosticSpec(message: "`openUIAction` is reserved by @OpenUIAction; rename the property", line: 4, column: 16)])
        diagnostics("""
            @OpenUIFunction
            struct Percent {
                static var openUIFunction = 1
                func callAsFunction() -> Double { 1 }
            }
            """, [DiagnosticSpec(message: "`openUIFunction` is reserved by @OpenUIFunction; rename the property", line: 3, column: 16)])
        diagnostics("""
            @OpenUITool
            struct SearchFlights {
                var from: String
                static let openUITool = 1
            }
            """, [DiagnosticSpec(message: "`openUITool` is reserved by @OpenUITool; rename the property", line: 4, column: 16)])
        diagnostics("""
            @OpenUITool
            struct SearchFlights {
                var from: String
                typealias OpenUIResult = [String]
            }
            """, [DiagnosticSpec(message: "`OpenUIResult` is reserved by @OpenUITool (the result type is `@OpenUITool(returns: T.self)`); "
                                 + "rename the type", line: 4, column: 15)])
    }

    /// A property and a static member may share a name, and no property collides with the
    /// generated functions (`openUIMake` takes a parameter): these are ordinary props.
    func testPropsNamedLikeStaticMembersAreProps() {
        assertMacroExpansion("""
            @OpenUIAction
            struct Open {
                var openUIMake: String
                var openUIAction: String
            }
            """, expandedSource: """
            struct Open {
                var openUIMake: String
                var openUIAction: String

                nonisolated static let openUIAction = OpenUIActionDefinition(
                    name: "Open",
                    description: "",
                    params: [
                        OpenUIProp._typed(String.self, "openUIMake", required: true),
                        OpenUIProp._typed(String.self, "openUIAction", required: true)
                    ]
                )

                nonisolated static func openUIMake(_ openUIParams: OpenUIValue) -> Self? {
                    let openUIArguments = OpenUIObjectValues(value: openUIParams)
                    guard let __openUI_openUIMake = openUIArguments.read(String.self, "openUIMake") else {
                        return nil
                    }
                    guard let __openUI_openUIAction = openUIArguments.read(String.self, "openUIAction") else {
                        return nil
                    }
                    return Self(openUIMake: __openUI_openUIMake, openUIAction: __openUI_openUIAction)
                }
            }

            extension Open: nonisolated OpenUIActionType {
                nonisolated init?(openUIParams: OpenUIValue) {
                    guard let openUIMade = Self.openUIMake(openUIParams) else {
                        return nil
                    }
                    self.init(openUIMake: openUIMade.openUIMake, openUIAction: openUIMade.openUIAction)
                    self = openUIMade
                }
            }
            """, macros: devxMacros)
    }
}

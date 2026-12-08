// The spec rules on a small library: no empty stubs for names nothing registers; `extend` lists a
// component without changing other components' unions and rejects a name already present;
// component groups; unions of unions; the tools the spec exports (lang-core ToolSpec).
import Foundation
@testable import OpenUI
import SwiftUI
import Testing

/// A component, for the typed props that cannot hold components.
@OpenUIComponent struct Leg: View {
    var from: String
    var body: some View { Text(from) }
}

/// Another component, for the groups.
@OpenUIComponent struct Hop: View {
    var to: String
    var body: some View { Text(to) }
}

/// An object type (an @OpenUIModel(.inline) struct).
@OpenUIModel(.inline) struct Stop { var city: String; var days: Int = 1 }

/// A component with props in a set order.
@OpenUIComponent struct Fare: View {
    var route: String
    var price: Double
    var note: String?
    var body: some View { Text(route) }
}

/// A union holding a union: printed as one.
@OpenUIModel enum Place { case stop(Stop); case name(String) }
@OpenUIModel enum Waypoint { case place(Place); case leg(Leg); case code(Int) }

/// A flight (a tool's result).
@OpenUIModel(.inline) struct Flight { var code: String; var price: Double }

/// Search flights between two airports.
@OpenUITool(returns: [Flight].self)
struct SearchFlights {
    var from: String
    var to: String
    var date: String?
    var limit: Int = 10
}

/// Preview a link.
@OpenUITool(returns: String.self)
struct GetURLPreview { var url: String }

/// Clear the cart.
@OpenUIName("empty_cart")
@OpenUITool
struct ClearCart {}

/// Book a leg (a tool cannot take a component).
@OpenUITool
struct BookLeg { var leg: Leg }

/// Share a leg (an action cannot take a component).
@OpenUIAction
struct ShareLeg { var leg: Leg }

/// Run a plan (an action cannot take an action).
@OpenUIAction
struct RunLater { var then: OpenUIActionPlan? }

/// The leg's title (a function cannot take a component).
@OpenUIFunction
struct LegTitle {
    var leg: Leg
    nonisolated func callAsFunction() -> String { "" }
}

/// A leg (a function cannot return a component).
@OpenUIFunction
struct MakeLeg {
    var from: String
    nonisolated func callAsFunction() -> Leg? { nil }
}

/// Uses the union of unions.
@OpenUIComponent struct Route: View {
    var stops: [Waypoint]
    var body: some View { Text("\(stops.count)") }
}

@MainActor
@Suite struct LibrarySpecTests {
    /// A component with a view that draws nothing.
    static func component(_ name: String, _ props: [OpenUIProp]) -> OpenUIComponentDefinition {
        OpenUIComponentDefinition(name: name, props: props) { _ in AnyView(EmptyView()) }
    }
    static let box = component("Box", [OpenUIProp("children", .array(.any), required: true)])
    static let card = component("Panel", [OpenUIProp("children", .array(.component(["Label", "Missing"])), required: true)])
    static let label = component("Label", [OpenUIProp("text", .string, required: true)])

    static func spec(_ library: OpenUILibrary) throws -> OpenUIValue { try OpenUIValue(json: library.specJSON) }

    @Test func strictLibraryStillRejectsUnknownNames() {
        #expect(throws: OpenUILibraryError.self) { try OpenUILibrary(components: [Self.box, Self.card, Self.label], root: "Box") }
    }

    @Test func exportSpecWritesTheSpec() throws {
        let library = try OpenUILibrary(components: [Self.box, Self.label], root: "Box")
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("openui-spec-\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: url) }
        try OpenUI.exportSpec(library, to: url)
        #expect(try String(contentsOf: url, encoding: .utf8) == library.specJSON + "\n")
    }

    @Test func checkSpecWritesThenGuardsTheCommittedSpec() throws {
        let library = try OpenUILibrary(components: [Self.box, Self.label], root: "Box")
        let other = try OpenUILibrary(components: [Self.label], root: "Label")
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("openui-spec-\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: url) }
        let read = { try String(contentsOf: url, encoding: .utf8) }

        try OpenUI.checkSpec(library, at: url)  // no file yet: written
        #expect(try read() == library.specJSON + "\n")
        try OpenUI.checkSpec(library, at: url)  // the same spec: passes
        let error = #expect(throws: OpenUISpecChanged.self) { try OpenUI.checkSpec(other, at: url) }
        #expect(error?.path == url.path)
        #expect(error?.description.contains("OPENUI_UPDATE_SPEC=1") == true)
        #expect(try read() == library.specJSON + "\n")  // a changed library leaves the file alone

        try OpenUI.checkSpec(other.specJSON + "\n", at: url, update: true)  // OPENUI_UPDATE_SPEC=1
        #expect(try read() == other.specJSON + "\n")
        try OpenUI.checkSpec(other, at: url)
    }

    /// With prompt options, the file is `{...spec, promptOptions}`, as `openui generate --spec` writes
    /// it: unset options are left out, the rest in lang-core's field order.
    @Test func specFileCarriesThePromptOptions() throws {
        let library = try OpenUILibrary(components: [Self.box, Self.label], root: "Box")
        let options = OpenUIPromptOptions(
            preamble: "You help with orders.", additionalRules: ["Never make up orders."],
            examples: [#"root = Box([Label("Hi")])"#], bindings: true)
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("openui-spec-\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: url) }

        try OpenUI.exportSpec(library, promptOptions: options, to: url)
        let text = try String(contentsOf: url, encoding: .utf8)
        #expect(text == String(library.specJSON.dropLast())
            + #","promptOptions":{"bindings":true,"preamble":"You help with orders.","#
            + #""examples":["root = Box([Label(\"Hi\")])"],"additionalRules":["Never make up orders."]}}"# + "\n")
        try OpenUI.checkSpec(library, promptOptions: options, at: url)  // the same file: passes
        #expect(throws: OpenUISpecChanged.self) { try OpenUI.checkSpec(library, at: url) }  // options dropped
        #expect(OpenUIPromptOptions().value.jsonString == "{}")
    }

    @Test func checkSpecDefaultsToAFileNextToTheTest() throws {
        let library = try OpenUILibrary(components: [Self.box, Self.label], root: "Box")
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        let testFile = dir.appendingPathComponent("SpecTests.swift").path
        try OpenUI.checkSpec(library, filePath: testFile)
        #expect(FileManager.default.fileExists(atPath: dir.appendingPathComponent("openui-spec.json").path))
    }

    /// An object type prints inline; a component type is a ref.
    @Test func objectAndComponentTypes() {
        #expect(LibrarySpec.typeText([Stop].openUIPropType) == "{city: string, days?: number}[]")
        #expect(LibrarySpec.typeText(Leg.openUIPropType) == "Leg")
    }

    /// lang-core createLibrary: a function or action may not take a built-in's, a component's or
    /// another call's name.
    @Test func callNamesMustNotClash() {
        let sum = OpenUIFunctionDefinition(name: "Sum", params: [], returns: Double.self) { _ in 1 }
        let half = OpenUIFunctionDefinition(name: "Half", params: [OpenUIProp("x", .number, required: true)], returns: Double.self) {
            $0.read(Double.self, "x").map { $0 / 2 }
        }
        #expect(throws: OpenUILibraryError.self) {
            try OpenUILibrary(components: [Self.box], root: "Box", typedFunctions: [sum], actions: [], tools: [], componentGroups: [])
        }
        #expect(throws: OpenUILibraryError.self) {
            try OpenUILibrary(components: [Self.box], root: "Box", typedFunctions: [],
                              actions: [OpenUIActionDefinition(name: "Box", params: [])], tools: [], componentGroups: [])
        }
        #expect(throws: OpenUILibraryError.self) {
            try OpenUILibrary(components: [Self.box], root: "Box", typedFunctions: [half],
                              actions: [OpenUIActionDefinition(name: "Half", params: [])], tools: [], componentGroups: [])
        }
        #expect(throws: Never.self) {
            try OpenUILibrary(components: [Self.box], root: "Box", typedFunctions: [half], actions: [], tools: [], componentGroups: [])
        }
    }

    /// `$defs` follow zod's depth-first order; `ActionExpression` only when a prop takes an action.
    @Test func defsInLangCoreOrder() throws {
        let button = Self.component("Go", [OpenUIProp("label", .string, required: true), OpenUIProp("action", .action)])
        let panel = Self.component("Panel", [OpenUIProp("children", .array(.component(["Label"])), required: true)])
        let plain = try Self.spec(try OpenUILibrary(components: [panel, Self.label], root: "Panel"))
        #expect(Self.defNames(plain) == ["Panel", "Label"])
        let withAction = try Self.spec(try OpenUILibrary(components: [button, Self.label], root: "Go"))
        #expect(Self.defNames(withAction) == ["Go", "ActionExpression", "Label"])
    }

    static func defNames(_ spec: OpenUIValue) -> [String] {
        guard case .object(let defs)? = spec[key: "schema"]?[key: "$defs"]?.kind else { return [] }
        return defs.keys
    }

    // MARK: Component groups

    static func groups(_ library: OpenUILibrary) throws -> String? { try spec(library)[key: "componentGroups"]?.jsonString }

    /// Typed groups keep the list's order and print lang-core's shape (`{name, components, notes?}`).
    @Test func typedGroupsInOrder() throws {
        let library = OpenUILibrary(root: Leg.self, components: [Leg.self, Hop.self],
                                    componentGroups: [OpenUIGroup("Trips", [Hop.self, Leg.self]),
                                                      OpenUIGroup("Hops", [Hop.self], notes: ["One hop per line."])])
        #expect(try Self.groups(library)
                == #"[{"name":"Trips","components":["Hop","Leg"]},{"name":"Hops","components":["Hop"],"notes":["One hop per line."]}]"#)
        #expect(library.componentNames == ["Leg", "Hop"], "list order is prompt order")
    }

    /// react-lang createLibrary keeps `componentGroups` as written: two groups of one name stay two
    /// groups (the prompt prints two headings and a component once, under the first).
    @Test func sameNameGroupsStaySeparate() throws {
        let library = OpenUILibrary(root: Leg.self, components: [Leg.self, Hop.self],
                                    componentGroups: [OpenUIGroup("A", [Leg.self, Hop.self]),
                                                      OpenUIGroup("A", [Hop.self], notes: ["n2"])])
        #expect(try Self.groups(library)
                == #"[{"name":"A","components":["Leg","Hop"]},{"name":"A","components":["Hop"],"notes":["n2"]}]"#)
    }

    /// `extend` keeps the library's groups and appends the given ones as written, a group with a
    /// name already present too (as the constructor does).
    @Test func extendAppendsGroups() throws {
        let base = OpenUILibrary(root: Leg.self, components: [Leg.self], componentGroups: [OpenUIGroup("Trips", [Leg.self], notes: ["a"])])
        let library = base.extend(components: [Hop.self], componentGroups: [OpenUIGroup("New", [Hop.self]),
                                                                        OpenUIGroup("Trips", [Hop.self], notes: ["b"])])
        #expect(try Self.groups(library)
                == #"[{"name":"Trips","components":["Leg"],"notes":["a"]},{"name":"New","components":["Hop"]},{"name":"Trips","components":["Hop"],"notes":["b"]}]"#)
        #expect(try Self.groups(base.extend(components: [Hop.self])) == #"[{"name":"Trips","components":["Leg"],"notes":["a"]}]"#)
        #expect(base.extend(components: [Hop.self]).specJSON == base.extend(components: [Hop.self]).specJSON)
    }

    /// react-lang `add`: `validatedExtend` throws on a component name the library already has (it
    /// never replaces one silently).
    @Test func extendRejectsANameAlreadyPresent() throws {
        let base = OpenUILibrary(root: Leg.self, components: [Leg.self])
        #expect {
            try base.validatedExtend(components: [Leg.self])
        } throws: { error in
            (error as? OpenUILibraryError)?.description == "Component \"Leg\" is already in the library; give it another name"
        }
        #expect(throws: OpenUILibraryError.self) { try base.validatedExtend(components: [Hop.self, Hop.self]) }
        #expect(throws: OpenUILibraryError.self) { try OpenUILibrary.validated(root: Leg.self, components: [Leg.self, Leg.self]) }
    }

    /// `OpenUILibrary(root:...)` and `extend(...)` stop the app with `OpenUILibrary: <reason>`,
    /// the reason `validated` and `validatedExtend` throw.
    @Test func stopMessageNamesTheReason() {
        do throws(OpenUILibraryError) {
            _ = try OpenUILibrary.validated(root: Leg.self, components: [Leg.self, Leg.self])
            Issue.record("expected a rejected definition")
        } catch {
            #expect(OpenUILibrary.stopMessage(error) == "OpenUILibrary: Component \"Leg\" is registered twice")
        }
    }

    /// lang-core validateChatLibrary: a group naming a component the library does not have is an error.
    @Test func groupErrors() {
        #expect {
            try OpenUILibrary(components: [Self.box, Self.label], root: "Box",
                              componentGroups: [OpenUIComponentGroup(name: "G", components: ["Label", "Nope"])])
        } throws: { error in
            (error as? OpenUILibraryError)?.description == "Component group \"G\" references unknown component \"Nope\"."
        }
        #expect {
            try OpenUILibrary.validated(root: Leg.self, components: [Leg.self], componentGroups: [OpenUIGroup("Trips", [Leg.self, Hop.self])])
        } throws: { error in
            (error as? OpenUILibraryError)?.description == "Component group \"Trips\" references unknown component \"Hop\"."
        }
        #expect(throws: OpenUILibraryError.self) {
            try OpenUILibrary(root: Leg.self, components: [Leg.self]).validatedExtend(componentGroups: [OpenUIGroup("X", [Hop.self])])
        }
    }

    // MARK: Unions of unions

    /// A union case holding a union adds its cases in its place, in the prompt and the schema.
    @Test func unionOfUnionsIsFlat() throws {
        #expect(LibrarySpec.typeText(Waypoint.openUIPropType) == "{city: string, days?: number} | string | Leg | number")
        let spec = try Self.spec(OpenUILibrary(root: Route.self, components: [Route.self, Leg.self]))
        #expect(spec[key: "components"]?[key: "Route"]?[key: "signature"]?.stringValue
                == "Route(stops: ({city: string, days?: number} | string | Leg | number)[])")
        let items = spec[key: "schema"]?[key: "$defs"]?[key: "Route"]?[key: "properties"]?[key: "stops"]?[key: "items"]
        #expect(items?[key: "anyOf"]?.arrayValue?.count == 4)
    }

    // MARK: Tools

    static func tools(_ library: OpenUILibrary) throws -> [OpenUIValue] { try spec(library)[key: "tools"]?.arrayValue ?? [] }

    /// The spec's `tools` are lang-core ToolSpecs: snake_case names (acronyms as one word), the
    /// description, inline schemas (no `$ref`), optional arguments absent from `required`, `{}` for
    /// no result, no `additionalProperties` (MCP tool schemas).
    @Test func toolsExportAsToolSpecs() throws {
        let library = OpenUILibrary(root: Leg.self, components: [Leg.self],
                                    tools: [SearchFlights.self, GetURLPreview.self, ClearCart.self])
        let tools = try Self.tools(library)
        #expect(tools.map { $0.jsonString } == [
            #"{"name":"search_flights","description":"Search flights between two airports.","inputSchema":{"type":"object","properties":{"from":{"type":"string"},"to":{"type":"string"},"date":{"type":"string"},"limit":{"default":10,"type":"number"}},"required":["from","to"]},"outputSchema":{"type":"array","items":{"type":"object","properties":{"code":{"type":"string"},"price":{"type":"number"}},"required":["code","price"]}}}"#,
            #"{"name":"get_url_preview","description":"Preview a link.","inputSchema":{"type":"object","properties":{"url":{"type":"string"}},"required":["url"]},"outputSchema":{"type":"string"}}"#,
            #"{"name":"empty_cart","description":"Clear the cart.","inputSchema":{"type":"object","properties":{}},"outputSchema":{}}"#,
        ])
        #expect(!library.specJSON.contains("\"$ref\":\"#/$defs/Flight"))
        // A library without tools has no `tools` key (the standard spec stays react-ui's).
        #expect(try Self.spec(OpenUILibrary(root: Leg.self, components: [Leg.self]))[key: "tools"] == nil)
        // `extend` adds tools after the library's.
        let extended = OpenUILibrary(root: Leg.self, components: [Leg.self], tools: [ClearCart.self]).extend(tools: [GetURLPreview.self])
        #expect(try Self.tools(extended).map { $0[key: "name"]?.stringValue } == ["empty_cart", "get_url_preview"])
    }

    /// A tool takes and returns data: a component argument, or one name twice, stops the library.
    @Test func toolErrors() {
        #expect {
            try OpenUILibrary.validated(root: Leg.self, components: [Leg.self], tools: [BookLeg.self])
        } throws: { error in
            (error as? OpenUILibraryError)?.description
                == "Tool \"book_leg\": param \"leg\" is Leg; a tool takes data only (no components, models or actions; data structs are @OpenUIModel(.inline))"
        }
        #expect(throws: OpenUILibraryError.self) {
            try OpenUILibrary.validated(root: Leg.self, components: [Leg.self], tools: [ClearCart.self, ClearCart.self])
        }
    }

    /// Actions and functions take (and return) data only: a component or an action would never decode.
    @Test func actionAndFunctionErrors() {
        func message(_ make: () throws -> OpenUILibrary) -> String? {
            do { _ = try make(); return nil } catch { return (error as? OpenUILibraryError)?.description }
        }
        #expect(message { try OpenUILibrary.validated(root: Leg.self, components: [Leg.self], actions: [ShareLeg.self]) }
            == "Action \"ShareLeg\": param \"leg\" is Leg; an action takes data only (no components, models or actions; data structs are @OpenUIModel(.inline))")
        #expect(message { try OpenUILibrary.validated(root: Leg.self, components: [Leg.self], actions: [RunLater.self]) }
            == "Action \"RunLater\": param \"then\" is ActionExpression; an action takes data only (no components, models or actions; data structs are @OpenUIModel(.inline))")
        #expect(message { try OpenUILibrary.validated(root: Leg.self, components: [Leg.self], functions: [LegTitle.self]) }
            == "Function \"LegTitle\": param \"leg\" is Leg; a function takes data only (no components, models or actions; data structs are @OpenUIModel(.inline))")
        #expect(message { try OpenUILibrary.validated(root: Leg.self, components: [Leg.self], functions: [MakeLeg.self]) }
            == "Function \"MakeLeg\": its result is Leg; a function returns data only (no components, models or actions; data structs are @OpenUIModel(.inline))")
    }

    /// The tool's arguments decode from a call; a missing required one does not fit.
    @Test func toolArgumentsDecode() {
        let args = SearchFlights.openUIMake(.object(["from": .string("DEL"), "to": .string("BOM")]))
        #expect(args?.from == "DEL" && args?.limit == 10 && args?.date == nil)
        #expect(SearchFlights.openUIMake(.object(["from": .string("DEL")])) == nil)
        #expect(ClearCart.openUIMake(.object([:])) != nil)
        #expect(SearchFlights.openUITool.returns.map(LibrarySpec.typeText) == "{code: string, price: number}[]")
        #expect(ClearCart.openUITool.returns == nil)
    }

    /// The string form keeps working.
    @Test func stringGroupsKeepWorking() throws {
        let library = try OpenUILibrary(components: [Self.box, Self.label], root: "Box",
                                        componentGroups: [OpenUIComponentGroup(name: "Text", components: ["Label"], notes: ["n"])])
        #expect(try Self.groups(library) == #"[{"name":"Text","components":["Label"],"notes":["n"]}]"#)
    }

    /// react-lang `library.components[name]` (Kotlin `OpenUILibrary.component(name)`): the name and
    /// the props in schema order; nil for a name the library does not register.
    @Test func componentNamedGivesNameAndProps() {
        let library = OpenUILibrary(root: Leg.self, components: [Leg.self, Fare.self])
        #expect(library.component(named: "Fare") == OpenUIComponentInfo(name: "Fare", props: ["route", "price", "note"]))
        #expect(library.component(named: "Leg")?.props == ["from"])
        #expect(library.component(named: "Hop") == nil)
    }
}

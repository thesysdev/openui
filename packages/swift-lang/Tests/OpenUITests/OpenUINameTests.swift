// @OpenUIName in each place, and the open-intelligent-ui gaps: named types (lang-core tagSchemaId),
// a binding of a union, a union case that is a children list, the statement id, a child's
// component type, function signatures and tool argument descriptions. The expected lines and
// $defs are what react-lang 1.2 prints for the equivalent zod (written next to each type).
#if os(macOS)
import AppKit
@_spi(OpenUIApp) @testable import OpenUI
@testable import OpenUIApp
import SwiftUI
import XCTest

@MainActor enum NT {
    static var lines: [String] = []
}

/// A colour.
@OpenUIName("Color")
@OpenUIModel
enum Shade: String, OpenUIChoice { case red, blue }             // tagSchemaId(z.enum(["red", "blue"]), "Color")

/// An image.
@OpenUIName("Img")
@OpenUIModel(.inline)
struct Picture { var src: String }                              // tagSchemaId(z.object({src: z.string()}), "Img")

/// Any child: a component or a text.
@OpenUIName("Node")
@OpenUIModel
enum Node { case entry(OpenUIEntry) }                           // tagSchemaId(z.any(), "Node")

/// A length.
@OpenUIName("Length")
@OpenUIModel
enum Length { case number(Double); case text(String) }          // tagSchemaId(z.union([z.number(), z.string()]), "Length")

/// A text or children.
@OpenUIModel
enum RichText { case text(String); case nodes([Node]) }         // z.union([z.string(), z.array(Node)])

/// A text or a number.
@OpenUIModel
enum InputValue { case text(String); case number(Double) }      // z.union([z.string(), z.number()])

/// An icon.
@OpenUIName("Icon")
@OpenUIComponent
struct OIUIcon: View {
    var name: String
    var body: some View { Text(name) }
}

/// Rich text.
@OpenUIName("Text")
@OpenUIComponent
struct OIUText: View {
    var text: RichText
    @OpenUIName("bg") var background: Shade?
    var img: Picture?
    var kids: [Node]
    @OpenUIBinding var v: Length?
    @OpenUIBinding var w: InputValue
    @Environment(\.openUIStatementId) private var statementId
    var body: some View {
        let text: String = switch self.text {
        case .text(let t): "text(\(t))"
        case .nodes(let nodes): "nodes(\(nodes.count))"
        }
        let kinds = kids.map { node -> String in
            switch node {
            case .entry(.scalar(let v)): return "scalar(\(v.displayString))"
            case .entry(.child(let c)): return "child(\(c.typeName))"
            }
        }
        let value: String = switch w {
        case .text(let t): "text(\(t))"
        case .number(let n): "number(\(Int(n)))"
        }
        let _ = NT.lines.append("Text \(statementId ?? "nil") \(text) \(background?.rawValue ?? "nil") \(img?.src ?? "nil") "
                                + "[\(kinds.joined(separator: ","))] \(value)")
        Text("x")
    }
}

/// f
@OpenUIFunction
struct F {
    var a: String?
    var `in`: Double
    nonisolated func callAsFunction() -> InputValue? { nil }    // z.union([z.string(), z.number()]).nullable()
}

/// A point.
@OpenUIModel(.inline)
struct XY { var x: Double }

/// g
@OpenUIFunction
struct G {
    var a: String
    nonisolated func callAsFunction() -> XY { XY(x: 1) }        // z.object({x: z.number()})
}

/// h
@OpenUIFunction
struct H {
    var a: String
    nonisolated func callAsFunction() -> [String: Double] { [:] }  // z.record(z.string(), z.number())
}

/// A day's total.
@OpenUIModel(.inline)
struct DayTotal {
    /// YYYY-MM-DD
    var day: String
    var total: Double
}

/// Orders per day.
@OpenUITool(returns: [DayTotal].self)
struct GetOrders {
    /// How many days back, up to 90.
    var days: Int?
}

/// The numbers from a to b.
@OpenUIName("Range")
@OpenUIFunction
struct RangeOf {
    var from: Double
    var to: Double
    nonisolated func callAsFunction() -> [Double] { Array(stride(from: from, through: to, by: 1)) }
}

/// Flip a setting.
@OpenUIName("Toggle")
@OpenUIAction
struct ToggleSetting { var key: String }

/// Every order.
@OpenUIName("orders.list")
@OpenUITool
struct ListOrders {}

/// A component named like a type.
@OpenUIName("Color")
@OpenUIComponent
struct Clash: View {
    var body: some View { Text("") }
}

/// Another type named Img.
@OpenUIName("Img")
@OpenUIModel(.inline)
struct OtherPicture { var url: String }

/// Uses it.
@OpenUIComponent
struct Twin: View {
    var picture: OtherPicture
    var body: some View { Text("") }
}

@MainActor
final class OpenUINameTests: XCTestCase {
    static let library = OpenUILibrary(root: OIUText.self, components: [OIUText.self, OIUIcon.self],
                                  functions: [F.self, G.self, H.self, RangeOf.self], actions: [ToggleSetting.self],
                                  tools: [GetOrders.self, ListOrders.self])

    func spec() throws -> OpenUIValue { try OpenUIValue(json: Self.library.specJSON) }

    /// The signatures react-lang 1.2 prints for the zod next to each type.
    func testSignaturesMatchLangCore() throws {
        let spec = try spec()
        XCTAssertEqual(spec[key: "components"]?[key: "Text"]?[key: "signature"]?.stringValue,
                       "Text(text: string | Node[], bg?: Color, img?: Img, kids: Node[], v?: $binding<Length>, w: $binding<string | number>)")
        XCTAssertEqual(spec[key: "components"]?[key: "Icon"]?[key: "signature"]?.stringValue, "Icon(name: string)")
        XCTAssertEqual(spec[key: "functions"]?[key: "F"]?[key: "signature"]?.stringValue, "F(a?: string, in: number) → string | number")
        XCTAssertEqual(spec[key: "functions"]?[key: "G"]?[key: "signature"]?.stringValue, "G(a: string) → {x: number}")
        XCTAssertEqual(spec[key: "functions"]?[key: "H"]?[key: "signature"]?.stringValue, "H(a: string) → Record<string, number>")
    }

    /// `@OpenUIName` on a function, action or tool is the name the model calls and the prompt prints.
    func testRenamedCalls() throws {
        let spec = try spec()
        XCTAssertEqual(spec[key: "functions"]?[key: "Range"]?[key: "signature"]?.stringValue, "Range(from: number, to: number) → number[]")
        XCTAssertNil(spec[key: "functions"]?[key: "RangeOf"])
        XCTAssertEqual(spec[key: "actions"]?[key: "Toggle"]?[key: "signature"]?.stringValue, "Toggle(key: string)")
        XCTAssertEqual(spec[key: "tools"]?.arrayValue?.map { $0[key: "name"]?.stringValue }, ["get_orders", "orders.list"])
        XCTAssertEqual(RangeOf.openUIFunction.name, "Range")
        XCTAssertEqual(ToggleSetting.openUIAction.name, "Toggle")
        XCTAssertEqual(ListOrders.openUITool.name, "orders.list")
    }

    /// Named types are `$defs` entries with `id`, referenced by `$ref`, in lang-core's order.
    func testNamedTypesInDefs() throws {
        let defs = try XCTUnwrap(try spec()[key: "schema"]?[key: "$defs"])
        guard case .object(let o) = defs.kind else { return XCTFail("no $defs") }
        XCTAssertEqual(o.entries.map(\.key), ["Text", "Node", "Color", "Img", "Length", "Icon"])
        XCTAssertEqual(defs[key: "Text"]?.jsonString,
                       ##"{"type":"object","properties":{"text":{"anyOf":[{"type":"string"},{"type":"array","items":{"$ref":"#/$defs/Node"}}]},"bg":{"$ref":"#/$defs/Color"},"img":{"$ref":"#/$defs/Img"},"kids":{"type":"array","items":{"$ref":"#/$defs/Node"}},"v":{"$ref":"#/$defs/Length"},"w":{"anyOf":[{"type":"string"},{"type":"number"}]}},"required":["text","kids","w"],"additionalProperties":false,"id":"Text","description":"Rich text."}"##)
        XCTAssertEqual(defs[key: "Node"]?.jsonString, #"{"id":"Node"}"#)
        XCTAssertEqual(defs[key: "Color"]?.jsonString, #"{"type":"string","enum":["red","blue"],"id":"Color"}"#)
        XCTAssertEqual(defs[key: "Img"]?.jsonString,
                       #"{"type":"object","properties":{"src":{"type":"string"}},"required":["src"],"additionalProperties":false,"id":"Img"}"#)
        XCTAssertEqual(defs[key: "Length"]?.jsonString, #"{"anyOf":[{"type":"number"},{"type":"string"}],"id":"Length"}"#)
    }

    /// A tool's argument and result field comments are their `description` (spec only).
    func testToolArgumentDescriptions() throws {
        let tool = try XCTUnwrap(try spec()[key: "tools"]?.arrayValue?.first)
        XCTAssertEqual(tool.jsonString,
                       #"{"name":"get_orders","description":"Orders per day.","inputSchema":{"type":"object","properties":{"days":{"type":"number","description":"How many days back, up to 90."}}},"outputSchema":{"type":"array","items":{"type":"object","properties":{"day":{"type":"string","description":"YYYY-MM-DD"},"total":{"type":"number"}},"required":["day","total"]}}}"#)
    }

    /// A type name is unique: two different types with one name, or a type named like a component,
    /// stop the library.
    func testNamesAreUnique() {
        XCTAssertThrowsError(try OpenUILibrary.validated(root: OIUText.self, components: [OIUText.self, OIUIcon.self, Clash.self])) {
            XCTAssertEqual("\($0)", "Type name \"Color\" (@OpenUIName) is also a component's name; give one of them another name")
        }
        XCTAssertThrowsError(try OpenUILibrary.validated(root: OIUText.self, components: [OIUText.self, OIUIcon.self, Twin.self])) {
            XCTAssertEqual("\($0)", "Two different types are named \"Img\" (@OpenUIName); give one of them another name")
        }
    }

    func settle(_ s: Double = 0.2) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }

    /// The named types decode; a children list in a union; the statement id; a child's type.
    func testRuntime() {
        NT.lines = []
        var errors: [OpenUIError] = []
        let session = OpenUISession(library: Self.library, onError: { errors = $0 })
        session.update(source: """
            root = Text(["Hi ", OIcon], "red", {src: "a.png"}, [Icon("x"), "y"], 3, "typed")
            OIcon = Icon("star")
            """, isStreaming: false)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 300, height: 300), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session))
        window.orderFront(nil)
        settle(until: { NT.lines.last == "Text root nodes(2) red a.png [child(Icon),scalar(y)] text(typed)" })
        XCTAssertEqual(NT.lines.last, "Text root nodes(2) red a.png [child(Icon),scalar(y)] text(typed)")
        XCTAssertEqual(errors.filter { $0.toolName == nil }, [], "only the unanswered tool")
        session.update(source: "root = Text(\"plain\", null, null, [], 3, 4)", isStreaming: false)
        settle(until: { NT.lines.last == "Text root text(plain) nil nil [] number(4)" })
        XCTAssertEqual(NT.lines.last, "Text root text(plain) nil nil [] number(4)")
        _ = window
    }
}
#endif

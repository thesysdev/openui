// Cases a port of a real library (open-intelligent-ui, 55 components) to the Kotlin renderer ran into, checked here
// too, each against what react-lang 1.2 does with the same library and program (captured in jsdom). The Kotlin
// renderer has the same tests (openui-fixture-it DogfoodTest).
#if os(macOS)
import AppKit
@_spi(OpenUIApp) @testable import OpenUI
@testable import OpenUIApp
import SwiftUI
import XCTest

@MainActor enum DF {
    static var lines: [String] = []
    static var press: (() -> Void)?
}

/// `string | any[]`.
@OpenUIModel
enum DFTrigger {
    case text(String)
    case items([OpenUIValue])
}

/// Draws its trigger as react's renderNode does.
@OpenUIName("Pop")
@OpenUIComponent
struct DFPop: View {
    var trigger: DFTrigger
    var body: some View {
        switch trigger {
        case .text(let t): let _ = DF.lines.append("Pop \(t)"); Text(t)
        case .items(let items): let _ = DF.lines.append("Pop \(items.count) items"); VStack { ForEach(items.indices, id: \.self) { OpenUIRender(items[$0]) } }
        }
    }
}

/// A label.
@OpenUIName("Tag")
@OpenUIComponent
struct DFTag: View {
    var label: String
    var body: some View { let _ = DF.lines.append("Tag \(label)"); Text(label) }
}

/// Shows each child's type and `size` prop, as its parent sees them.
@OpenUIName("Parent")
@OpenUIComponent
struct DFParent: View {
    var children: [OpenUIValue]
    var body: some View {
        let line = children.map { c -> String in
            if case .element(let el) = c.kind { return "\(el.typeName){\"size\":\(el.props["size"]?.jsonString ?? "null")}" }
            return c.jsonString
        }.joined(separator: " | ")
        let _ = DF.lines.append("Parent " + line)
        Text(line)
    }
}

/// A title.
@OpenUIName("Title")
@OpenUIComponent
struct DFTitle: View {
    var text: String
    var size: String?
    var body: some View { Text(text) }
}

/// Runs its action when the test presses it.
@OpenUIName("Trigger")
@OpenUIComponent
struct DFTriggerButton: View {
    var label: String
    var action: OpenUIActionPlan?
    @Environment(\.openUITrigger) private var trigger
    var body: some View {
        let _ = DF.press = { [trigger, label, action] in trigger(label, action, validateForm: false) }
        Text(label)
    }
}

/// A card.
@OpenUIName("Card")
@OpenUIComponent
struct DFCard: View {
    var title: String
    var sub: String?
    var body: some View { let _ = DF.lines.append("Card \(title)\(sub ?? "")"); Text(title + (sub ?? "")) }
}

/// The number of items.
@OpenUIName("Len")
@OpenUIFunction
struct DFLen {
    var xs: [OpenUIValue]
    nonisolated func callAsFunction() -> Double { Double(xs.count) }
}

/// The items.
@OpenUIName("Echo")
@OpenUIFunction
struct DFEcho {
    var xs: [OpenUIValue]
    nonisolated func callAsFunction() -> [OpenUIValue] { xs }
}

/// `number[] | boolean`.
@OpenUIModel
enum DFSizeArg {
    case numbers([Double])
    case flag(Bool)
}

/// Its size.
@OpenUIName("Size")
@OpenUIFunction
struct DFSize {
    var v: DFSizeArg
    nonisolated func callAsFunction() -> Double {
        switch v { case .numbers(let n): Double(n.count); case .flag: 1 }
    }
}

/// `any[] | string` (open-intelligent-ui's `@Includes`).
@OpenUIModel
enum DFListOrText {
    case items([OpenUIValue])
    case text(String)
}

/// True if the list has the item, or the text contains it.
@OpenUIName("Includes")
@OpenUIFunction
struct DFIncludes {
    var list: DFListOrText
    var item: OpenUIValue
    nonisolated func callAsFunction() -> Bool {
        switch list {
        case .items(let xs): xs.contains { $0.jsonString == item.jsonString }
        case .text(let t): t.contains(item.displayString)
        }
    }
}

/// Always throws.
@OpenUIName("Boom")
@OpenUIFunction
struct DFBoom {
    var x: String
    struct Kaput: Error, LocalizedError { var errorDescription: String? { "kaput" } }
    nonisolated func callAsFunction() throws -> String { throw Kaput() }
}

/// Join amount and currency (the README's function).
@OpenUIFunction
struct FormatPrice {
    var amount: Double; var currency: String
    nonisolated func callAsFunction() -> String { "\(currency) \(OpenUIValue.number(amount).displayString)" }
}

/// Always throws an NSError.
@OpenUIName("BoomNS")
@OpenUIFunction
struct DFBoomNS {
    var x: String
    nonisolated func callAsFunction() throws -> String {
        throw NSError(domain: "qa", code: 1, userInfo: [NSLocalizedDescriptionKey: "boom"])
    }
}

/// The screen.
@OpenUIName("Col")
@OpenUIComponent
struct DFCol: View {
    var children: OpenUIChildren
    var body: some View { VStack(alignment: .leading) { children } }
}

@MainActor
final class DogfoodTests: XCTestCase {
    static let library = OpenUILibrary(
        root: DFCol.self,
        components: [DFCol.self, DFPop.self, DFTag.self, DFParent.self, DFTitle.self, DFTriggerButton.self, DFCard.self],
        functions: [DFLen.self, DFEcho.self, DFSize.self, DFBoom.self, DFBoomNS.self, DFIncludes.self, FormatPrice.self])

    override func setUp() { MainActor.assumeIsolated { DF.lines = []; DF.press = nil } }

    func settle(_ s: Double = 0.3) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }

    /// Draws `source` and waits until `drawn` holds (by default: something drew).
    func render(_ source: String, onError: @escaping @MainActor ([OpenUIError]) -> Void,
                until drawn: () -> Bool = { !DF.lines.isEmpty }) -> (OpenUISession, NSWindow) {
        let session = OpenUISession(library: Self.library, onError: onError)
        session.update(source: source, isStreaming: false)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).frame(width: 358))
        window.orderFront(nil)
        settle(until: drawn)
        return (session, window)
    }

    /// react: the lone `Tag` reaches Pop as written and is drawn ("ctde", onError `[]`). Native: a value that fits
    /// none of the union's cases is a type-mismatch and the Pop is left out (Provenance 18), never a silent drop.
    func testALoneComponentInAStringOrListUnionIsReported() {
        var errors: [OpenUIError] = []
        let (_, w) = render("root = Col([Pop(Tag(\"c\")), Pop(\"t\"), Pop([Tag(\"d\"), \"e\"])])", onError: { errors = $0 },
                            until: { DF.lines.contains("Pop t") && DF.lines.contains("Tag d") && !errors.isEmpty })
        XCTAssertFalse(DF.lines.contains("Tag c"), "\(DF.lines)")
        XCTAssertTrue(DF.lines.contains("Pop t") && DF.lines.contains("Tag d"), "\(DF.lines)")
        XCTAssertEqual(errors.map(\.code.rawValue), ["type-mismatch"], "\(errors)")
        _ = w
    }

    /// react: the Parent sees `Title{"size":"lg"}`, then `Title{"size":"sm"}` after the press.
    func testAParentReadsItsChildsNewPropsWhenOnlyTheChildChanged() {
        let (_, w) = render("$s = \"lg\"\nroot = Col([Parent([Title(\"Big\", $s)]), Trigger(\"go\", @Set($s, \"sm\"))])", onError: { _ in },
                            until: { DF.press != nil && DF.lines.contains { $0.hasPrefix("Parent") } })
        XCTAssertEqual(DF.lines.last(where: { $0.hasPrefix("Parent") }), "Parent Title{\"size\":\"lg\"}")
        DF.press?()
        settle(until: { DF.lines.last(where: { $0.hasPrefix("Parent") }) == "Parent Title{\"size\":\"sm\"}" })
        XCTAssertEqual(DF.lines.last(where: { $0.hasPrefix("Parent") }), "Parent Title{\"size\":\"sm\"}", "\(DF.lines)")
        _ = w
    }

    /// react: "n=3,a" (both nulls kept), onError `[]`.
    func testAnAnyListArgumentKeepsItsNullItems() {
        var errors: [OpenUIError] = []
        let (_, w) = render("root = Col([Card(\"n=\" + @Len([null, 1, null]), \"\" + @Echo([null, \"a\"]))])", onError: { errors = $0 },
                            until: { DF.lines.last == "Card n=3,a" })
        XCTAssertEqual(DF.lines.last, "Card n=3,a")
        XCTAssertEqual(errors, [])
        _ = w
    }

    /// react: Card "A", sub null, one runtime-error "Evaluating prop \"sub\" on Card failed: @Boom threw: kaput".
    func testAFunctionThatThrowsIsARuntimeError() {
        var errors: [OpenUIError] = []
        let (_, w) = render("root = Col([Card(\"A\", @Boom(\"x\"))])", onError: { errors = $0 },
                            until: { DF.lines.last == "Card A" && !errors.isEmpty })
        XCTAssertEqual(DF.lines.last, "Card A")
        XCTAssertEqual(errors.map(\.code.rawValue), ["runtime-error"])
        XCTAssertTrue(errors.first?.message.contains("@Boom threw: kaput") == true, "\(errors)")
        _ = w
    }

    /// react-lang writes a number as `String(n)`: `INR 6120`, `INR 9.5`.
    func testTheReadmeFormatPriceWritesNumbersAsJavaScriptDoes() {
        let (_, w) = render("root = Col([Card(@FormatPrice(6120, \"INR\"), @FormatPrice(9.5, \"EUR\"))])", onError: { _ in },
                            until: { DF.lines.last == "Card INR 6120EUR 9.5" })
        XCTAssertEqual(DF.lines.last, "Card INR 6120EUR 9.5")
        _ = w
    }

    /// An NSError reads as its localizedDescription (JavaScript `err.message`), as a tool's error.
    func testAFunctionThatThrowsAnNSErrorReportsItsDescription() {
        var errors: [OpenUIError] = []
        let (_, w) = render("root = Col([Card(\"A\", @BoomNS(\"x\"))])", onError: { errors = $0 },
                            until: { DF.lines.last == "Card A" && !errors.isEmpty })
        XCTAssertEqual(errors.map(\.code.rawValue), ["runtime-error"])
        XCTAssertTrue(errors.first?.message.hasSuffix("@BoomNS threw: boom") == true, "\(errors)")
        _ = w
    }

    /// react calls `Size(17)`, whose `v.map` throws: Card "A", one runtime-error "... @Size threw: v.map is not a
    /// function". A typed function cannot be called with 17 for `number[] | boolean`: the argument is checked (unions
    /// are, Provenance 18) and reported as the same runtime-error, never a silent null.
    func testAnArgumentThatFitsNoneOfItsTypesIsARuntimeError() {
        var errors: [OpenUIError] = []
        let (_, w) = render("$a = 17\nroot = Col([Card(\"A\", \"\" + @Size($a))])", onError: { errors = $0 },
                            until: { DF.lines.last == "Card A" && !errors.isEmpty })
        XCTAssertEqual(DF.lines.last, "Card A")
        XCTAssertEqual(errors.map(\.code.rawValue), ["runtime-error"], "\(errors)")
        XCTAssertTrue(errors.first?.message.contains("@Size: field \"/v\" expects array | boolean but got number") == true, "\(errors)")
        _ = w
    }

    /// react (open-intelligent-ui's `@Includes`, `list: z.union([z.array(z.any()), z.string()])`): `@Includes(17, 1)`
    /// calls the function with 17, whose `list.some` throws: Card "A", one runtime-error "... @Includes threw:
    /// list.some is not a function". A number is text only in a component prop (Provenance 18), never in a
    /// function argument: the same runtime-error here, not `"17".contains("1")`. Text given as text still works.
    func testANumberIsNotTextInAFunctionArgument() {
        var errors: [OpenUIError] = []
        let (_, w) = render("root = Col([Card(\"A\", @Includes(17, 1)), Card(\"B\", @Includes(\"217\", 1))])", onError: { errors = $0 },
                            until: { DF.lines.contains("Card Btrue") && !errors.isEmpty })
        XCTAssertTrue(DF.lines.contains("Card A") && DF.lines.contains("Card Btrue"), "\(DF.lines)")
        XCTAssertFalse(DF.lines.contains("Card Atrue"), "\(DF.lines)")
        XCTAssertEqual(errors.map(\.code.rawValue), ["runtime-error"], "\(errors)")
        XCTAssertTrue(errors.first?.message.contains("@Includes: field \"/list\" expects array | string but got number") == true, "\(errors)")
        _ = w
    }

    /// react draws `Pop(17)`'s trigger with renderNode: "17", onError `[]`, written in the program or from a `$variable`.
    /// In a prop, the union's `string` case reads it as text.
    func testANumberIsTextInAUnionProp() {
        for source in ["root = Col([Pop(17)])", "$n = 17\nroot = Col([Pop($n)])"] {
            DF.lines = []
            var errors: [OpenUIError] = []
            let (_, w) = render(source, onError: { errors = $0 }, until: { DF.lines.contains("Pop 17") })
            XCTAssertEqual(DF.lines.filter { $0.hasPrefix("Pop") }, ["Pop 17"], "\(source): \(DF.lines)")
            XCTAssertEqual(errors, [], source)
            _ = w
        }
    }
}
#endif

// The shared cross-platform fixture (Fixtures/reference.mjs: a react-lang library written with zod)
// written with the typed API. Its exported spec must equal the reference's (components, groups,
// root, tools), and lang-core's prompt for it must equal the reference's prompt byte for byte. The
// Android SDK has the same test over the same files.
import Foundation
import OpenUI
import SwiftUI
import XCTest

/// A screen.
@OpenUIComponent
struct Screen: View {
    var title: String
    var children: [ScreenItem]
    var body: some View {
        VStack {
            Text(title)
            ForEach(children.indices, id: \.self) { i in
                switch children[i] {
                case .tabs(let v): v
                case .row(let v): v
                case .seatPicker(let v): v
                case .passengerCount(let v): v
                case .flightCard(let v): v
                }
            }
        }
    }
}

/// What a screen holds.
@OpenUIModel
enum ScreenItem {
    case tabs(Tabs)
    case row(Row)
    case seatPicker(SeatPicker)
    case passengerCount(PassengerCount)
    case flightCard(FlightCard)
}

/// A cabin class.
enum Cabin: String, OpenUIChoice {
    case economy, business
    case premiumEconomy = "premium-economy"
}

/// A flight between two airports.
@OpenUIComponent
struct FlightCard: View {
    var from: String
    var to: String
    var price: Double?
    var cabin: Cabin = .economy
    var onBook: OpenUIActionPlan?
    var body: some View {
        Button("\(from) → \(to)") { onBook?() }
    }
}

/// One data series.
@OpenUIModel
struct Series {
    var name: String
    var values: [Double]
}

/// Lines over categories.
@OpenUIComponent
struct LineChart: View {
    var labels: [String]
    var series: [Series]
    var body: some View { Text(series.map(\.name).joined(separator: ", ")) }
}

/// One tab.
@OpenUIModel
struct TabItem {
    var label: String
    var content: [TabContent]
}

/// What a tab holds.
@OpenUIModel
enum TabContent {
    case flightCard(FlightCard)
    case lineChart(LineChart)
}

/// Tabs over content.
@OpenUIComponent
struct Tabs: View {
    var items: [TabItem]
    var body: some View { Text(items.map(\.label).joined(separator: " | ")) }
}

/// An image.
@OpenUIModel(.inline)
struct ImageRef {
    var src: String
    var alt: String?
}

/// A string, an image or a flight.
@OpenUIModel
enum Leading {
    case text(String)
    case image(ImageRef)
    case flightCard(FlightCard)
}

/// A row with a leading item.
@OpenUIComponent
struct Row: View {
    var leading: Leading
    var title: String
    var body: some View { Text(title) }
}

/// Pick a seat.
@OpenUIComponent
struct SeatPicker: View {
    var name: String
    var seats: [String]
    var rules: OpenUIRules?
    @OpenUIBinding var value: String?
    var body: some View {
        OpenUIFormField(name, value: $value, rules: rules) { field in
            Picker("Seat", selection: field.$value) {
                Text("None").tag(String?.none)
                ForEach(seats, id: \.self) { Text($0).tag(Optional($0)) }
            }
        }
    }
}

/// Count passengers.
@OpenUIComponent
struct PassengerCount: View {
    @OpenUIBinding var count: Int
    var body: some View { Stepper("\(count)", value: $count.binding) }
}

/// Copy a text.
@OpenUIAction
struct CopyToClipboard {
    var text: String
}

/// Join amount and currency.
@OpenUIFunction
struct FormatPrice {
    var amount: Double
    var currency: String
    func callAsFunction() -> String { "\(currency) \(amount)" }
}

/// A flight a search found.
@OpenUIModel(.inline)
struct Flight {
    var code: String
    var price: Double
}

/// Search flights between two airports.
@OpenUITool(returns: [Flight].self)
struct SearchFlights {
    var from: String
    var to: String
    var date: String?
}

enum Fixture {
    static let library = OpenUILibrary(
        root: Screen.self,
        components: [Screen.self, FlightCard.self, Series.self, LineChart.self, TabItem.self, Tabs.self, Row.self,
                     SeatPicker.self, PassengerCount.self],
        componentGroups: [
            OpenUIGroup("Travel", [Screen.self, FlightCard.self, Row.self, Tabs.self, TabItem.self],
                        notes: ["- Show flights as FlightCard."]),
            OpenUIGroup("Charts", [LineChart.self, Series.self]),
            OpenUIGroup("Forms", [SeatPicker.self, PassengerCount.self], notes: ["- Wrap fields in a form."]),
        ],
        functions: [FormatPrice.self],
        actions: [CopyToClipboard.self],
        tools: [SearchFlights.self])
}

final class SharedFixtureTests: XCTestCase {
    func fixture(_ name: String) throws -> URL {
        try XCTUnwrap(Bundle.module.url(forResource: name, withExtension: nil, subdirectory: "Fixtures"))
    }

    /// components, componentGroups, root and tools equal the reference's spec (as JSON values).
    func testSpecEqualsTheReference() throws {
        let spec = try JSONSerialization.jsonObject(with: Data(Fixture.library.specJSON.utf8)) as! NSDictionary
        let expected = try JSONSerialization.jsonObject(with: Data(contentsOf: fixture("expected-spec.json"))) as! NSDictionary
        for key in ["components", "componentGroups", "root", "tools"] {
            XCTAssertNotNil(expected[key], key)
            XCTAssertEqual(spec[key] as? NSObject, expected[key] as? NSObject, key)
        }
    }

    /// lang-core's generateSystemPrompt (react-lang's, as the reference runs it) on the exported spec
    /// prints the reference's prompt, byte for byte.
    func testPromptEqualsTheReference() throws {
        let env = ProcessInfo.processInfo.environment
        // The package.json next to the node_modules holding @openuidev/react-lang (reference.mjs's):
        // by default this repository's packages/react-lang, once `pnpm install` and its build ran.
        let reactLang = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .appendingPathComponent("../../../react-lang").standardized
        let oracle = env["OPENUI_REACT_LANG_PACKAGE_JSON"] ?? reactLang.appendingPathComponent("package.json").path
        if env["OPENUI_REACT_LANG_PACKAGE_JSON"] == nil,
           !FileManager.default.fileExists(atPath: reactLang.appendingPathComponent("node_modules").path)
            || !FileManager.default.fileExists(atPath: reactLang.appendingPathComponent("dist").path) {
            throw XCTSkip("react-lang is not installed and built at \(reactLang.path) (pnpm install, pnpm --filter @openuidev/react-lang build, or set OPENUI_REACT_LANG_PACKAGE_JSON)")
        }
        let paths = (env["PATH"] ?? "").split(separator: ":").map(String.init) + ["/opt/homebrew/bin", "/usr/local/bin"]
        guard let node = paths.map({ $0 + "/node" }).first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else {
            throw XCTSkip("node is not installed")
        }
        guard FileManager.default.fileExists(atPath: oracle) else {
            throw XCTSkip("react-lang is not at \(oracle) (set OPENUI_REACT_LANG_PACKAGE_JSON)")
        }
        let specFile = FileManager.default.temporaryDirectory.appendingPathComponent("openui-shared-fixture-\(UUID().uuidString).json")
        try Data(Fixture.library.specJSON.utf8).write(to: specFile)
        defer { try? FileManager.default.removeItem(at: specFile) }

        let process = Process()
        process.executableURL = URL(fileURLWithPath: node)
        process.arguments = [try fixture("prompt.mjs").path, specFile.path, oracle]
        let out = Pipe(), err = Pipe()
        process.standardOutput = out
        process.standardError = err
        try process.run()
        let prompt = out.fileHandleForReading.readDataToEndOfFile()
        let errors = err.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        XCTAssertEqual(process.terminationStatus, 0, String(decoding: errors, as: UTF8.self))
        let expected = try Data(contentsOf: fixture("expected-prompt.txt"))
        XCTAssertEqual(prompt, expected, "first difference at byte \(zip(prompt, expected).prefix { $0 == $1 }.count)")
    }
}

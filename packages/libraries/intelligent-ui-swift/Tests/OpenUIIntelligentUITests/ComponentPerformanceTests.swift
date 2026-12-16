// How long each heavy component takes to draw while the model streams it, chunk by chunk, with
// PerformanceTests' streamed chat column. Each workload is many of one component (or one large
// one); each test fails when a late chunk takes longer than its budget. The budgets hold in a
// debug build with margin; `BENCH=1 swift test -c release -Xswiftc -enable-testing --filter
// ComponentPerformanceTests` prints the release numbers.
#if os(macOS)
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class ComponentPerformanceTests: XCTestCase {
    private let bench = PerformanceTests()

    private func run(_ name: String, _ source: String, chunks: Int) -> PerformanceTests.Result {
        bench.run(name, source, chunks: chunks)
    }

    // MARK: Workloads

    /// `count` charts of `points` rows each: bar, line, area and scatter in turn, with every fifth a pie.
    static func charts(_ count: Int, points: Int) -> String {
        let kinds = ["bar", "line", "area", "scatter", "pie"]
        var lines = ["root = Col([" + (0..<count).map { "c\($0)" }.joined(separator: ", ") + "], 3)"]
        for index in 0..<count {
            let kind = kinds[index % kinds.count]
            let n = kind == "pie" ? 8 : points
            let rows = (0..<n).map { i in
                "{x: \(kind == "scatter" ? "\(i)" : "\"P\(i)\""), a: \((i * 37 + index) % 100), b: \((i * 53 + index * 7) % 80)}"
            }
            lines.append(#"c\#(index) = Chart("\#(kind)", [\#(rows.joined(separator: ", "))], "x")"#)
        }
        return lines.joined(separator: "\n")
    }

    /// `count` rows, each three Icons and two Badges (one with a glyph).
    static func icons(_ count: Int) -> String {
        let names = ["map-pin", "star", "heart", "check-circle", "clock", "truck", "info", "alert-triangle", "calendar", "user"]
        var lines = ["root = Col([" + (0..<count).map { "r\($0)" }.joined(separator: ", ") + "], 1)"]
        for index in 0..<count {
            let a = names[index % 10], b = names[(index + 3) % 10], c = names[(index + 7) % 10]
            lines.append(#"r\#(index) = Row([Icon("\#(a)", "sm"), Icon("\#(b)", "md", "info"), Icon("\#(c)", "lg"), Badge("Tag \#(index)", "success", "\#(b)"), Badge("Plain \#(index % 9)")], 2)"#)
        }
        return lines.joined(separator: "\n")
    }

    /// One Code block of `count` lines.
    static func code(_ count: Int) -> String {
        let body = (0..<count).map { "    let value\($0) = items.map { $0 * \($0) }.filter { $0 > \($0 % 17) } // line \($0)" }
            .joined(separator: "\\n")
        return #"root = Col([Title("Source", "md"), Code("func compute() {\n\#(body)\n}", "swift")])"#
    }

    /// One List of `count` ListItems with a title, a subtitle and a trailing time.
    static func list(_ count: Int) -> String {
        let items = (0..<count).map { #"ListItem("Item number \#($0) with a title", "A subtitle that wraps on narrow columns \#($0)", "\#($0 % 12):00")"# }
        return #"root = Col([Title("Agenda", "md"), List([\#(items.joined(separator: ", "))], "none", true)], 3)"#
    }

    /// A plain bulleted List of `count` strings.
    static func bullets(_ count: Int) -> String {
        let items = (0..<count).map { #""Point \#($0): a short line of **bold** and `code` text""# }
        return #"root = Col([List([\#(items.joined(separator: ", "))])], 3)"#
    }

    /// A Form of `count` inputs of every kind, each bound to its own state.
    static func form(_ count: Int) -> String {
        var fields: [String] = []
        var state: [String] = []
        for index in 0..<count {
            switch index % 8 {
            case 0:
                fields.append(#"Input($v\#(index), "Name \#(index)", "text", "Type here", {required: true})"#)
                state.append(#"$v\#(index) = """#)
            case 1:
                fields.append(#"Select($v\#(index), [{value: "a", label: "Alpha"}, {value: "b", label: "Beta"}, {value: "c", label: "Gamma"}], "Pick \#(index)", "Choose")"#)
                state.append(#"$v\#(index) = "a""#)
            case 2:
                fields.append(#"Checkbox($v\#(index), "Agree \#(index)")"#)
                state.append("$v\(index) = false")
            case 3:
                fields.append(#"Slider($v\#(index), 0, 100, 5, "Level \#(index)", "%")"#)
                state.append("$v\(index) = 40")
            case 4:
                fields.append(#"RadioGroup($v\#(index), ["One", "Two", "Three"], "Choice \#(index)")"#)
                state.append(#"$v\#(index) = "One""#)
            case 5:
                fields.append(#"TextArea($v\#(index), "Notes \#(index)", "Write something", 3)"#)
                state.append(#"$v\#(index) = """#)
            case 6:
                fields.append(#"SegmentedControl($v\#(index), ["S", "M", "L"])"#)
                state.append(#"$v\#(index) = "M""#)
            default:
                fields.append(#"DatePicker($v\#(index), "Date \#(index)", "2026-01-01", "2026-12-31")"#)
                state.append("$v\(index) = null")
            }
        }
        return #"root = Col([Title("Settings", "md"), Form([\#(fields.joined(separator: ", "))])], 3)"# + "\n" + state.joined(separator: "\n")
    }

    /// One Svg of `count` shapes and labels.
    static func svg(_ count: Int) -> String {
        let shapes = (0..<count).map { index -> String in
            let x = index % 40 * 10, y = index / 40 * 10
            switch index % 5 {
            case 0: return #"Rect(\#(x), \#(y), 8, 8, "chart1", "ink", 1)"#
            case 1: return #"Circle(\#(x + 4), \#(y + 4), 4, "chart2")"#
            case 2: return #"Line(\#(x), \#(y), \#(x + 8), \#(y + 8), "info", 1)"#
            case 3: return #"Path("M\#(x) \#(y) L\#(x + 8) \#(y) L\#(x + 4) \#(y + 8) Z", "chart3")"#
            default: return #"SvgText("\#(index)", \#(x + 4), \#(y + 7), 5, "muted", "middle")"#
            }
        }
        return #"root = Col([Svg([\#(shapes.joined(separator: ", "))], "0 0 400 \#(count / 40 * 10 + 10)", "A grid of shapes")])"#
    }

    /// `count` text leaves of every kind: Title, Text with inline Markdown, Caption, Label, Link, Quote, Math.
    static func texts(_ count: Int) -> String {
        var lines = ["root = Col([" + (0..<count).map { "t\($0)" }.joined(separator: ", ") + "], 2)"]
        for index in 0..<count {
            let leaf: String
            switch index % 7 {
            case 0: leaf = #"Title("Heading \#(index)", "md")"#
            case 1: leaf = #"Text("Body text with **bold**, *italic* and `code` number \#(index) that wraps over lines.", "sm")"#
            case 2: leaf = #"Caption("A caption \#(index)")"#
            case 3: leaf = #"Text([Icon("clock", "sm"), " 25 min · ", Badge("Easy \#(index)", "success"), " · serves 4"], "sm")"#
            case 4: leaf = #"Link("Open link \#(index)", "https://example.com/\#(index)")"#
            case 5: leaf = #"Quote("A quoted line \#(index) that runs on.", "Someone")"#
            default: leaf = #"Math("\\frac{a + \#(index)}{2} \\geq \\sqrt{ab}")"#
            }
            lines.append("t\(index) = \(leaf)")
        }
        return lines.joined(separator: "\n")
    }

    /// Each workload draws what it claims to, so the budgets time real components.
    func testWorkloadsDraw() {
        let expected: [(String, String, Int)] = [
            (Self.charts(5, points: 20), "Chart", 5), (Self.icons(10), "Icon", 30), (Self.icons(10), "Badge", 20),
            (Self.code(10), "Code", 1), (Self.list(10), "List", 1), (Self.bullets(10), "List", 1),
            (Self.form(16), "Input", 2), (Self.form(16), "DatePicker", 2), (Self.svg(50), "Svg", 1), (Self.texts(14), "Math", 2), (Self.texts(14), "Quote", 2),
        ]
        for (source, component, count) in expected {
            let drawn = Drawn(source, width: 720, height: 900)
            XCTAssertEqual(drawn.mounted[component], count, component)
            drawn.window.close()
        }
    }

    // MARK: Budgets
    //
    // Late-chunk medians in a debug build on the worker Mac, before and after the fixes this
    // suite came with: charts 66 -> 66, icons 69 -> 59, code 22 -> 6.4, list 14 -> 14,
    // bullets 21 -> 13, form 14 -> 14, svg 42 -> 42, texts 40 -> 37 ms. Each budget is about twice
    // the new median, so a loaded machine passes and the old cost fails where it was large (code).

    func testThirtyChartsStreamWithinBudget() {
        let result = run("charts30x200", Self.charts(30, points: 200), chunks: 60)
        XCTAssertLessThan(result.lateMedian, 150, result.line)
    }

    func testIconsAndBadgesStreamWithinBudget() {
        let result = run("icons300", Self.icons(300), chunks: 60)
        XCTAssertLessThan(result.lateMedian, 130, result.line)
    }

    func testLongCodeStreamsWithinBudget() {
        let result = run("code400", Self.code(400), chunks: 100)
        XCTAssertLessThan(result.lateMedian, 15, result.line)
    }

    func testHundredListItemsStreamWithinBudget() {
        let result = run("list100", Self.list(100), chunks: 60)
        XCTAssertLessThan(result.lateMedian, 35, result.line)
    }

    func testBulletListStreamsWithinBudget() {
        let result = run("bullets200", Self.bullets(200), chunks: 60)
        XCTAssertLessThan(result.lateMedian, 30, result.line)
    }

    func testFiftyInputFormStreamsWithinBudget() {
        let result = run("form50", Self.form(50), chunks: 60)
        XCTAssertLessThan(result.lateMedian, 35, result.line)
    }

    func testLargeSvgStreamsWithinBudget() {
        let result = run("svg1000", Self.svg(1000), chunks: 60)
        XCTAssertLessThan(result.lateMedian, 100, result.line)
    }

    func testTextLeavesStreamWithinBudget() {
        let result = run("texts350", Self.texts(350), chunks: 60)
        XCTAssertLessThan(result.lateMedian, 90, result.line)
    }
}
#endif

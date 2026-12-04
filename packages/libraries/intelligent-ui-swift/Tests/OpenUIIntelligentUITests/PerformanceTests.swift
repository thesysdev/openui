// How long the library takes to draw a streamed answer, chunk by chunk, as a chat does: the
// program grows, the session takes each prefix and the hosting view lays it out in a scroll view.
// Each test streams a large answer and fails when a chunk takes longer than its budget. The
// budgets hold in a debug build; `BENCH=1 swift test -c release -Xswiftc -enable-testing
// --filter PerformanceTests` prints the numbers this package's README quotes.
#if os(macOS)
import AppKit
@testable import OpenUI
import SwiftUI
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class PerformanceTests: XCTestCase {
    /// One streamed answer on screen in a 720×900 chat column.
    @MainActor final class Stream {
        let session = OpenUISession(library: IntelligentUI.library)
        let window: NSWindow
        let host: NSHostingView<AnyView>

        /// `scrolls` false draws the answer with no scroll view around it, so nothing windows it.
        init(width: CGFloat = 720, height: CGFloat = 900, scrolls: Bool = true) {
            TestWindows.quiet
            window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: width, height: height), styleMask: [.borderless],
                              backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            let session = session
            let answer = scrolls ? AnyView(ScrollView { OpenUIView(session: session) })
                : AnyView(OpenUIView(session: session).frame(maxHeight: .infinity, alignment: .top))
            host = NSHostingView(rootView: AnyView(answer.frame(width: width, height: height).background(Color.white)))
            window.contentView = host
            window.orderFront(nil)
            pump()
        }

        func pump() {
            RunLoop.main.run(until: Date())
            host.layoutSubtreeIfNeeded()
            host.displayIfNeeded()
        }

        /// The milliseconds one chunk takes, from the session's update to a laid out, drawn view.
        func chunk(_ source: String, streaming: Bool = true) -> Double {
            let start = DispatchTime.now().uptimeNanoseconds
            session.update(source: source, isStreaming: streaming)
            pump()
            return Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000
        }

        /// Stream `source` in `count` prefixes, then finish it; the time of each chunk.
        func stream(_ source: String, chunks count: Int) -> [Double] {
            let characters = Array(source)
            var times: [Double] = []
            for index in 1...count {
                let end = characters.count * index / count
                times.append(chunk(String(characters[..<end]), streaming: index < count))
            }
            times.append(chunk(source, streaming: false))
            return times
        }

        func close() { window.close() }
    }

    /// The resident footprint in MB (what Activity Monitor's Memory column shows).
    static func footprint() -> Double {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        let result = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
            }
        }
        return result == KERN_SUCCESS ? Double(info.phys_footprint) / 1_048_576 : 0
    }

    struct Result {
        let name: String
        let times: [Double]
        let memory: Double
        /// The streamed chunks: all but the last two updates, which complete the answer.
        var streamed: ArraySlice<Double> { times.dropLast(2) }
        /// The update that completes the answer (streaming ends, and the text becomes selectable).
        var completion: Double { times.suffix(2).max() ?? 0 }
        /// The slowest streamed chunk of the last quarter, where the answer is largest.
        var lateMax: Double { streamed.suffix(max(1, streamed.count / 4)).max() ?? 0 }
        /// The median streamed chunk of the last quarter.
        var lateMedian: Double {
            let late = streamed.suffix(max(1, streamed.count / 4)).sorted()
            return late.isEmpty ? 0 : late[late.count / 2]
        }
        var total: Double { times.reduce(0, +) }
        var line: String {
            String(format: "%@: %d chunks, total %.0f ms, late chunk median %.1f ms, max %.1f ms, completion %.1f ms, memory +%.0f MB",
                   name, times.count, total, lateMedian, lateMax, completion, memory)
        }
    }

    func run(_ name: String, _ source: String, chunks: Int, scrolls: Bool = true) -> Result {
        let before = Self.footprint()
        let stream = Stream(scrolls: scrolls)
        let times = stream.stream(source, chunks: chunks)
        stream.close()
        let result = Result(name: name, times: times, memory: Self.footprint() - before)
        print("BENCH " + result.line)
        if ProcessInfo.processInfo.environment["BENCH"] != nil {
            let line = result.line + "\n"
            let url = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("oiu-bench.txt")
            if let handle = try? FileHandle(forWritingTo: url) {
                handle.seekToEndOfFile()
                handle.write(Data(line.utf8))
                try? handle.close()
            } else {
                try? Data(line.utf8).write(to: url)
            }
        }
        return result
    }

    // MARK: Workloads

    /// 200 cards, each a title, a line of text and a row of badges with a button.
    static func cards(_ count: Int) -> String {
        var lines = ["root = Col([" + (0..<count).map { "c\($0)" }.joined(separator: ", ") + "], 3)"]
        for index in 0..<count {
            lines.append(#"c\#(index) = Card([Title("Card \#(index)", "md"), Text("A short line of body text that wraps on a narrow column, number \#(index).", "sm"), Row([Badge("New", "success"), Badge("Tag \#(index % 7)"), Spacer(), Button("Open")], 2)])"#)
        }
        return lines.joined(separator: "\n")
    }

    /// A table of `count` rows and four columns, streamed one row literal at a time.
    static func table(_ count: Int) -> String {
        let rows = (0..<count).map { #"["Row \#($0)", "Item with a longer name \#($0 % 37)", \#($0 * 13 % 1000), "**ok**"]"# }
        return #"root = Col([Title("Inventory"), t])"# + "\nt = Table([\"Name\", \"Item\", \"Qty\", \"State\"], [" + rows.joined(separator: ", ") + "])"
    }

    /// A table of `count` rows with a Badge in each, as a model writes a status column.
    static func badgeTable(_ count: Int) -> String {
        let states = ["Ready", "Late", "Blocked", "Done"]
        let rows = (0..<count).map { #"["Row \#($0)", \#($0 * 7), Badge("\#(states[$0 % 4])")]"# }
        return "root = Table([\"Name\", \"Value\", \"State\"], [" + rows.joined(separator: ", ") + "])"
    }

    /// One long Markdown answer: headings, paragraphs, lists, code and a table.
    static func markdown(_ sections: Int) -> String {
        let escaped = markdownText(sections).replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
            .replacingOccurrences(of: "\n", with: "\\n")
        return #"root = Col([Markdown("\#(escaped)")])"#
    }

    /// The Markdown text of `markdown(_:)`.
    static func markdownText(_ sections: Int) -> String {
        var text = ""
        for index in 0..<sections {
            text += "## Section \(index)\n\nThis paragraph explains part \(index) with **bold**, *italic* and `code` spans, "
            text += "and enough words to wrap over several lines in a chat column of ordinary width.\n\n"
            text += "- First point of \(index)\n- Second point with a [link](https://example.com/\(index))\n- Third point\n\n"
            if index % 5 == 0 {
                text += "```swift\nlet value = \(index)\nprint(value)\n```\n\n| A | B |\n|---|---|\n| \(index) | two |\n\n"
            }
        }
        return text
    }

    // MARK: Budgets (looser in a debug build; the release numbers are in each comment)

    /// Release: late-chunk median about 65 ms, completion about 700 ms; before, 299 ms per chunk.
    /// Most of what is left is the runtime's cost per node (800 nodes on a bare library take 48 ms
    /// per chunk where plain SwiftUI takes 10 ms).
    func testTwoHundredCardsStreamWithinBudget() {
        let result = run("cards200", Self.cards(200), chunks: 60)
        #if DEBUG
        XCTAssertLessThan(result.lateMedian, 400, result.line)
        #else
        XCTAssertLessThan(result.lateMedian, 110, result.line)
        XCTAssertLessThan(result.lateMax, 250, result.line)
        #endif
    }

    /// Release (M-series Mac, loaded): late-chunk median 14-17 ms, max 23-26 ms, memory +55 MB; before
    /// the windowed table, median 530 ms, max 733 ms, +1116 MB. Most of a late chunk is the runtime
    /// parsing the 2,000-row program; in a debug build that parse alone is ~70 ms (median 85 ms, max 190 ms).
    func testTwoThousandRowTableStreamsWithinBudget() {
        let result = run("table2000", Self.table(2000), chunks: 60)
        #if DEBUG
        XCTAssertLessThan(result.lateMax, 300, result.line)
        #else
        XCTAssertLessThan(result.lateMedian, 25, result.line)
        XCTAssertLessThan(result.lateMax, 60, result.line)
        #endif
        XCTAssertLessThan(result.memory, 150, result.line)
    }

    /// A Badge in every row, in a chat's scroll view (thesys #132). Release: late-chunk median about
    /// 21 ms, max 26 ms; the rows on screen are redrawn on every chunk, because the runtime makes
    /// new component objects for them each time.
    func testFourHundredBadgeRowsStreamWithinBudget() {
        let result = run("badges400", Self.badgeTable(400), chunks: 40)
        #if DEBUG
        XCTAssertLessThan(result.lateMedian, 140, result.line)
        #else
        XCTAssertLessThan(result.lateMedian, 40, result.line)
        XCTAssertLessThan(result.lateMax, 70, result.line)
        #endif
    }

    /// A table with no vertical scroll view around it draws every row (thesys #132). Offered the
    /// window's height, the rows were measured again on every chunk: release late-chunk median
    /// 93 ms before, about 40 ms now. With a Badge in every row the same table takes about 240 ms,
    /// over half of it in the runtime's `OpenUIRender`, which sorts all the table's children to
    /// find each cell's component (thesys #134); that case has no budget here.
    func testATableOutsideAScrollViewStreamsWithinBudget() {
        let result = run("text400-bare", Self.table(400), chunks: 40, scrolls: false)
        #if DEBUG
        XCTAssertLessThan(result.lateMedian, 85, result.line)
        #else
        XCTAssertLessThan(result.lateMedian, 70, result.line)
        #endif
    }

    /// Release: late-chunk median about 10 ms, completion about 320 ms; before, 1,086 ms per chunk
    /// and 65 s for the whole answer.
    func testLongMarkdownStreamsWithinBudget() {
        let result = run("markdown", Self.markdown(80), chunks: 200)
        #if DEBUG
        XCTAssertLessThan(result.lateMedian, 120, result.line)
        #else
        XCTAssertLessThan(result.lateMedian, 25, result.line)
        XCTAssertLessThan(result.lateMax, 60, result.line)
        XCTAssertLessThan(result.completion, 700, result.line)
        #endif
        XCTAssertLessThan(result.memory, 300, result.line)
    }
}
#endif

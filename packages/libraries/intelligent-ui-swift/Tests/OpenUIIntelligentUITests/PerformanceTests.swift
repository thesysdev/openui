// How long the library takes to draw a streamed answer, chunk by chunk, as a chat does: the
// program grows, the session takes each prefix and the hosting view lays it out in a scroll view.
// Each test streams a large answer and fails when a chunk takes longer than its budget. The
// budgets hold in a debug build; `BENCH=1 swift test -c release -Xswiftc -enable-testing
// --filter PerformanceTests` prints the numbers this package's README quotes.
#if os(macOS)
import AppKit
import OpenUI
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

        init(width: CGFloat = 720, height: CGFloat = 900) {
            window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: width, height: height), styleMask: [.borderless],
                              backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            let session = session
            host = NSHostingView(rootView: AnyView(ScrollView { OpenUIView(session: session) }
                .frame(width: width, height: height).background(Color.white)))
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
        var last: Double { times.last ?? 0 }
        /// The slowest chunk of the last quarter, where the answer is largest.
        var lateMax: Double { times.suffix(max(1, times.count / 4)).max() ?? 0 }
        /// The median chunk of the last quarter.
        var lateMedian: Double {
            let late = times.suffix(max(1, times.count / 4)).sorted()
            return late.isEmpty ? 0 : late[late.count / 2]
        }
        var total: Double { times.reduce(0, +) }
        var line: String {
            String(format: "%@: %d chunks, total %.0f ms, late chunk median %.1f ms, max %.1f ms, memory +%.0f MB",
                   name, times.count, total, lateMedian, lateMax, memory)
        }
    }

    func run(_ name: String, _ source: String, chunks: Int) -> Result {
        let before = Self.footprint()
        let stream = Stream()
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

    /// One long Markdown answer: headings, paragraphs, lists, code and a table.
    static func markdown(_ sections: Int) -> String {
        var text = ""
        for index in 0..<sections {
            text += "## Section \(index)\n\nThis paragraph explains part \(index) with **bold**, *italic* and `code` spans, "
            text += "and enough words to wrap over several lines in a chat column of ordinary width.\n\n"
            text += "- First point of \(index)\n- Second point with a [link](https://example.com/\(index))\n- Third point\n\n"
            if index % 5 == 0 {
                text += "```swift\nlet value = \(index)\nprint(value)\n```\n\n| A | B |\n|---|---|\n| \(index) | two |\n\n"
            }
        }
        let escaped = text.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
            .replacingOccurrences(of: "\n", with: "\\n")
        return #"root = Col([Markdown("\#(escaped)")])"#
    }

    // MARK: Budgets (debug build; release runs several times faster)

    func testTwoHundredCardsStreamWithinBudget() {
        let result = run("cards200", Self.cards(200), chunks: 60)
        XCTAssertLessThan(result.lateMax, 120, result.line)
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

    func testLongMarkdownStreamsWithinBudget() {
        let result = run("markdown", Self.markdown(80), chunks: 200)
        XCTAssertLessThan(result.lateMax, 60, result.line)
        XCTAssertLessThan(result.memory, 300, result.line)
    }
}
#endif

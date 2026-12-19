// Timer drawn from OpenUI Lang programs and run on the real clock: Start counts its bound value down
// once a second so other statements react, Pause stops it, Reset restores the value from the first
// start, an unbound Timer counts its own field, and it is disabled while the message streams.
#if os(macOS)
import OpenUI
import SwiftUI
import XCTest
@testable import OpenUIIntelligentUI
@testable import OpenUIIntelligentUIApp

@MainActor
final class TimerDrawingTests: XCTestCase {
    func testTheClockShowsMinutesAndSecondsOrHoursMinutesAndSeconds() {
        XCTAssertEqual(TimerCountdown.clock(0), "0:00")
        XCTAssertEqual(TimerCountdown.clock(65), "1:05")
        XCTAssertEqual(TimerCountdown.clock(3600), "1:00:00")
        XCTAssertEqual(TimerCountdown.clock(3725), "1:02:05")
        XCTAssertEqual(TimerCountdown.left(2.9), 2, "floored")
        XCTAssertEqual(TimerCountdown.left(-4), 0, "never below 0")
        XCTAssertEqual(TimerCountdown.left(.infinity), 0)
    }

    func testStartCountsTheBoundValueDownPauseStopsItAndResetRestoresIt() throws {
        let drawn = Drawn("""
        $left = 3
        root = Col([Timer($left, "Tea"), Text($left == 0 ? "Ready" : "Steeping " + $left)])
        """)
        XCTAssertTrue(drawn.screenText.contains("0:03"), "\(drawn.screenText)")
        try drawn.click(text: "Start")
        drawn.settle(1.4)
        XCTAssertEqual(drawn.state["$left"], .number(2), "one tick a second")
        XCTAssertTrue(drawn.screenText.contains("Steeping 2"), "\(drawn.screenText)")
        try drawn.click(text: "Pause")
        drawn.settle(1.2)
        XCTAssertEqual(drawn.state["$left"], .number(2), "paused")
        XCTAssertTrue(drawn.screenText.contains { $0.hasSuffix("Resume") }, "\(drawn.screenText)")
        try drawn.click(text: "Resume")
        drawn.settle(2.3)
        XCTAssertEqual(drawn.state["$left"], .number(0), "stops at 0")
        XCTAssertTrue(drawn.screenText.contains("Ready"), "\(drawn.screenText)")
        drawn.settle(1.1)
        XCTAssertEqual(drawn.state["$left"], .number(0))
        try drawn.click(text: "Reset")
        XCTAssertEqual(drawn.state["$left"], .number(3), "the value from the first start")
    }

    func testAnUnboundTimerCountsItsOwnField() throws {
        let drawn = Drawn("""
        root = Col([plank])
        plank = Timer(2, "Plank")
        """)
        try drawn.click(text: "Start")
        drawn.settle(1.4)
        XCTAssertEqual(drawn.state["plank"]?[key: "value"], .number(1), "\(drawn.state)")
        XCTAssertTrue(drawn.screenText.contains("0:01"))
    }

    func testStartIsRefusedWhileTheMessageStreams() throws {
        let source = """
        $left = 5
        root = Col([Timer($left)])
        """
        let drawn = Drawn(source, streaming: true)
        try drawn.click(text: "Start")
        drawn.settle(1.3)
        XCTAssertEqual(drawn.state["$left"], .number(5))
        drawn.update(source)
        try drawn.click(text: "Start")
        drawn.settle(1.3)
        XCTAssertEqual(drawn.state["$left"], .number(4))
    }
}
#endif

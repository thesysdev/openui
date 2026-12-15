// Flashcard and Celebration drawn from OpenUI Lang programs.
#if os(macOS)
import OpenUI
import SwiftUI
import XCTest
@_spi(OpenUIIntelligentUIParts) @testable import OpenUIIntelligentUI
@testable import OpenUIIntelligentUIApp

@MainActor
final class FlashcardTests: XCTestCase {
    func testAFlashcardShowsItsFrontAndFlipsToItsBack() throws {
        let drawn = Drawn(#"root = Col([Flashcard("Bonjour", "Hello")], 0)"#, width: 300, height: 300, reduceMotion: true)
        XCTAssertEqual(drawn.mounted["Flashcard"], 1)
        let card = try drawn.frame(0)
        XCTAssertEqual(card.width, 300)
        XCTAssertEqual(card.height, 168)
        var text = try drawn.visibleText()
        XCTAssert(text.contains("Bonjour"), "\(text)")
        XCTAssert(text.contains("Tap to flip"), "\(text)")
        XCTAssertFalse(text.contains("Hello"))
        drawn.click(card.midX, card.midY)
        text = try drawn.visibleText()
        XCTAssert(text.contains("Hello"), "\(text)")
        XCTAssertFalse(text.contains("Bonjour"))
        // The back is the surface fill.
        let back = try drawn.pixel(card.minX + 20, card.minY + 20)
        XCTAssert(back.isClose(to: try swatch(IntelligentTheme.light.surface, over: .white), within: 3), "\(back)")
    }

    func testAFaceDrawsItsComponentsAndTheCardKeepsTheLargerFace() throws {
        let drawn = Drawn(#"""
        root = Col([Flashcard([Title("Front"), Text("one"), Text("two"), Text("three"), Text("four"), Text("five")], "Back", "Think first")], 0)
        """#, width: 300, height: 500, reduceMotion: true)
        XCTAssertEqual(drawn.mounted["Title"], 1)
        XCTAssertEqual(drawn.mounted["Text"], 5)
        XCTAssertGreaterThan(try drawn.frame(0).height, 168)
        XCTAssert(try drawn.visibleText().contains("Think first"))
    }
}

@MainActor
final class CelebrationTests: XCTestCase {
    func testTheTriggerFiresOnlyOnAFalseToTrueChangeAfterAPress() {
        var trigger = CelebrationTrigger()
        XCTAssertFalse(trigger.update(when: true, paused: false, acted: true), "already true when it appeared")
        XCTAssertFalse(trigger.update(when: false, paused: false, acted: true))
        XCTAssert(trigger.update(when: true, paused: false, acted: true))
        XCTAssertFalse(trigger.update(when: false, paused: false, acted: false))
        XCTAssertFalse(trigger.update(when: true, paused: false, acted: false), "no press since it appeared")
        var paused = CelebrationTrigger()
        _ = paused.update(when: false, paused: false, acted: true)
        XCTAssertFalse(paused.update(when: true, paused: true, acted: true), "ignored while streaming")
        XCTAssert(paused.update(when: true, paused: false, acted: true), "shown once it settles")
    }

    func testConfettiPiecesKeepUpstreamsStyles() {
        XCTAssertEqual(Confetti.pieces.count, 70)
        let piece = Confetti.pieces[13]
        XCTAssertEqual(piece.left, 0.81)
        XCTAssertEqual(piece.color, 1)
        XCTAssertEqual(piece.delay, .milliseconds(120))
        XCTAssertEqual(piece.duration, .milliseconds(1200 + 689))
        XCTAssertEqual(piece.drift, 23)
        XCTAssertEqual(piece.spin, 541)
        XCTAssertEqual(Confetti.lifetime, .milliseconds(2200))
    }

    /// Celebration takes no space or gap, and the next sibling's spacing
    /// follows the component before it.
    /// In a chat scrolled 900 points down a long answer, the confetti falls over what is on screen.
    func testConfettiCoversThePartOfAScrolledAnswerOnScreen() {
        XCTAssertEqual(CelebrationOverlay.offset(showing: CGRect(x: 0, y: -900, width: 700, height: 800)),
                       CGSize(width: 0, height: 900))
        XCTAssertEqual(CelebrationOverlay.offset(showing: CGRect(x: 0, y: 40, width: 700, height: 800)), .zero,
                       "an answer that starts below the top of the scroll view keeps its place")
    }

    func testCelebrationDrawsNothingInPlace() throws {
        let drawn = Drawn(#"root = Col([Title("A"), Celebration(false), Title("B")])"#, width: 300, height: 300)
        let reference = Drawn(#"root = Col([Title("A"), Title("B")])"#, width: 300, height: 300)
        XCTAssertEqual(drawn.mounted["Celebration"], 1)
        XCTAssertEqual(try drawn.frame(2).minY, try reference.frame(1).minY)
    }

    /// A press in the program, then the condition turning true, bursts
    /// confetti over the answer for 2.2 s; with no press, or under Reduce
    /// Motion, nothing shows. (A cached window drawing shows the pieces'
    /// final, fallen positions, so the host's bursts are read instead.)
    func testAPressThenTheConditionBurstsConfetti() throws {
        for (press, reduceMotion) in [(true, false), (false, false), (true, true)] {
            var seen: [[UUID]] = []
            let drawn = Drawn(#"root = Col([Flashcard("Q", "A"), Celebration(false)], 0)"#, width: 300, height: 400,
                              reduceMotion: reduceMotion) { environment in
                environment.celebrationBurstsChanged = CelebrationBurstsObserver { seen.append($0) }
            }
            // A press on the card (a SwiftUI button) counts.
            if press { drawn.click(150, 80) }
            drawn.update(#"root = Col([Flashcard("Q", "A"), Celebration(true)], 0)"#)
            let burst = seen.contains { !$0.isEmpty }
            XCTAssertEqual(burst, press && !reduceMotion, "press \(press) reduceMotion \(reduceMotion)")
            if burst {
                drawn.settle(2.5)
                XCTAssertEqual(seen.last, [], "the burst is removed after 2.2 s")
            }
        }
    }
}
#endif

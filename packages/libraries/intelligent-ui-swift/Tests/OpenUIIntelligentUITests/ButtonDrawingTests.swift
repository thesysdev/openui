// Button, IconButton and Pressable drawn from OpenUI Lang programs and clicked: their actions run
// through the runtime (upstream's `useRunAction`), a Button without an action sends its label, all
// three are disabled while the message streams, and their looks follow upstream's values. Ported
// from openui-rs's ButtonActionTests and ButtonDrawingTests.
#if os(macOS)
import OpenUI
import SwiftUI
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class ButtonDrawingTests: XCTestCase {
    func testAClickRunsTheDeclaredStepsInOrderForAllThree() throws {
        let drawn = Drawn("""
        $n = 0
        $m = 0
        $k = 0
        root = Col([go, more, tile, Text("n " + $n + " m " + $m + " k " + $k)])
        go = Button("Go", Action([@Set($n, 1), @Set($n, $n * 10), @ToAssistant("Done")]))
        more = IconButton("plus", Action([@Set($m, 2), @Set($m, $m + 3)]), "More")
        tile = Pressable([Text("Tile")], Action([@Set($k, 5), @Set($k, $k - 1)]))
        """)
        XCTAssertEqual(drawn.mounted["Button"], 1, "\(drawn.mounted)")
        try drawn.click("Button")
        XCTAssertEqual(drawn.state["$n"], .number(10), "in order: 1, then 1 * 10")
        XCTAssertEqual(drawn.actions.map(\.humanFriendlyMessage), ["Done"])
        XCTAssertEqual(drawn.actions.first?.formState?["$n"], .number(10))
        try drawn.click("IconButton")
        XCTAssertEqual(drawn.state["$m"], .number(5))
        try drawn.click("Pressable")
        XCTAssertEqual(drawn.state["$k"], .number(4))
        XCTAssertEqual(drawn.actions.count, 1)
        let text = try drawn.visibleText()
        XCTAssertTrue(text.contains("n 10 m 5 k 4"), "\(text)")
    }

    func testAButtonWithoutAnActionSendsItsLabelAndTheOthersDoNothing() throws {
        let drawn = Drawn("""
        $n = 0
        root = Col([Button("Plan my trip"), IconButton("plus", null, "More"), Pressable([Text("Tile")])])
        """)
        try drawn.click("Button")
        XCTAssertEqual(drawn.actions.map(\.type), ["continue_conversation"])
        XCTAssertEqual(drawn.actions.map(\.humanFriendlyMessage), ["Plan my trip"])
        let state = drawn.state
        try drawn.click("IconButton")
        try drawn.click("Pressable")
        XCTAssertEqual(drawn.actions.count, 1, "IconButton and Pressable need an action")
        XCTAssertEqual(drawn.state, state)
    }

    func testAllThreeAreDisabledWhileTheMessageStreamsAndRunNothing() throws {
        let source = """
        $n = 0
        root = Col([Button("Go", @Set($n, 1)), IconButton("plus", @Set($n, 2)), Pressable([Text("Tile")], @Set($n, 3)), Button("Send")])
        """
        let drawn = Drawn(source, streaming: true)
        XCTAssertEqual(drawn.mounted["Button"], 2, "\(drawn.mounted)")
        try drawn.click("Button", 0)
        try drawn.click("IconButton")
        try drawn.click("Pressable")
        try drawn.click("Button", 1)
        XCTAssertNil(drawn.state["$n"].flatMap { $0 == .number(0) ? nil : $0 })
        XCTAssertEqual(drawn.actions.count, 0)
        drawn.update(source)
        try drawn.click("Button", 0)
        XCTAssertEqual(drawn.state["$n"], .number(1), "enabled once the message is done")
    }

    func testTheDisabledPropDisablesOnlyAButtonAndFadesIt() throws {
        let drawn = Drawn("""
        root = Col([Button("Off", null, "solid", null, null, null, true), Button("On")], 2)
        """)
        try drawn.click("Button", 0)
        XCTAssertEqual(drawn.actions.count, 0)
        try drawn.click("Button", 1)
        XCTAssertEqual(drawn.actions.map(\.humanFriendlyMessage), ["On"])
        // The disabled solid pill is ink at 40% over white, the enabled one ink.
        let off = drawn.placed("Button")[0], on = drawn.placed("Button")[1]
        let faded = try drawn.pixel(off.minX + 6, off.midY), solid = try drawn.pixel(on.minX + 6, on.midY)
        XCTAssertLessThan(solid.r, 40, "\(solid)")
        XCTAssertGreaterThan(faded.r, 120, "\(faded)")
    }

    func testLooksFollowUpstream() throws {
        let theme = IntelligentTheme.light
        XCTAssertEqual(ButtonLook().minHeight, 36)
        XCTAssertEqual(ButtonLook(size: .sm).minHeight, 32)
        XCTAssertEqual(ButtonLook(size: .lg).fontSize, 15)
        XCTAssertEqual(ButtonLook(variant: .ghost, size: .lg).horizontalPadding, 10)
        XCTAssertEqual(ButtonLook(size: .sm).iconSide, 14)
        XCTAssertEqual(ButtonLook().label(theme), theme.onInk)
        XCTAssertEqual(ButtonLook(color: .danger).label(theme), theme.canvas)
        XCTAssertEqual(ButtonLook(variant: .outline, color: .success).label(theme), theme.success)
        XCTAssertNil(ButtonLook(color: .primary).tone)
        XCTAssertEqual(ButtonLook().fill(theme, hovered: true, pressed: false), theme.inkHover)
        XCTAssertEqual(ButtonLook(variant: .outline).fill(theme, hovered: false, pressed: false), theme.canvas)
        XCTAssertEqual(ButtonLook(variant: .soft).fill(theme, hovered: true, pressed: false), theme.pressed)
        XCTAssertEqual(ButtonLook(variant: .ghost).fill(theme, hovered: true, pressed: false), theme.hover)
        XCTAssertNil(ButtonLook(variant: .ghost).fill(theme, hovered: false, pressed: false))
        XCTAssertTrue(ButtonLook(color: .danger).brightens(hovered: true))
        XCTAssertEqual(ButtonLook(variant: .outline).border(theme), theme.border)
        XCTAssertEqual(IconButtonLook(variant: .ghost).glyph(theme), theme.muted)
        XCTAssertEqual(IconButtonLook().glyph(theme, enabled: false), theme.ink.mixedWithTransparent(0.2))
        XCTAssertEqual(IconButtonLook(variant: .ghost).border(theme, enabled: false), theme.ink.mixedWithTransparent(0.06))
        XCTAssertEqual(PressableLook(selected: true, checklist: false).wash(hovered: false, pressed: false, enabled: true), 0.06)
        XCTAssertEqual(PressableLook(selected: true, checklist: true).wash(hovered: true, pressed: false, enabled: true), 0)
        XCTAssertEqual(PressableLook(selected: false, checklist: true).scale(hovered: true, pressed: false, enabled: true,
                                                                             reducesMotion: false), 1)
    }

    func testButtonSizesBlockAndIconAreDrawn() throws {
        let drawn = Drawn("""
        root = Col([small, wide, iconic], 2)
        small = Button("Small", null, "solid", null, "sm")
        wide = Button("Wide", null, "outline", null, null, null, null, true)
        iconic = IconButton("plus", null, "Add")
        """, width: 300)
        let frames = drawn.placed("Button")
        XCTAssertEqual(frames[0].height, 32)
        XCTAssertLessThan(frames[0].width, 100, "a Button hugs its label at the start of a column")
        XCTAssertEqual(frames[1].width, 300, "block fills the column")
        XCTAssertEqual(frames[1].height, 36)
        XCTAssertEqual(drawn.frames("IconButton").first?.size, CGSize(width: 32, height: 32))
    }

    func testASelectedPressableShowsItsBadgeAndAChecklistTileDoesNot() throws {
        let drawn = Drawn("""
        root = Col([tile, line], 2)
        tile = Pressable([Text("Tile")], @Set($x, 1), true, 4)
        line = Pressable([Row([Text("Eggs")])], @Set($x, 2), true, 4)
        """, width: 300)
        let tiles = drawn.placed("Pressable")
        XCTAssertEqual(tiles.count, 2)
        // The 18-point ink badge sits 8 points inside the top-right corner.
        let badge = try drawn.pixel(tiles[0].maxX - 8 - 4, tiles[0].minY + 8 + 9)
        XCTAssertLessThan(badge.r, 60, "\(badge)")
        let none = try drawn.pixel(tiles[1].maxX - 8 - 4, tiles[1].minY + 8 + 9)
        XCTAssertGreaterThan(none.r, 200, "\(none)")
    }

    func testAPopoverTriggerDrawsWhatItsControlsSay() throws {
        let drawn = Drawn("""
        root = Col([Popover([Button("Details"), IconButton("info"), Pressable([Text("Tile")], @Set($x, 1))], "Body")])
        """)
        XCTAssertNil(drawn.mounted["Button"], "a Button in a trigger draws its label: \(drawn.mounted)")
        XCTAssertNil(drawn.mounted["IconButton"])
        XCTAssertNil(drawn.mounted["Pressable"])
        let text = try drawn.visibleText().joined(separator: " ")
        XCTAssertTrue(text.contains("Details"), text)
        XCTAssertTrue(text.contains("Tile"), text)
    }
}
#endif

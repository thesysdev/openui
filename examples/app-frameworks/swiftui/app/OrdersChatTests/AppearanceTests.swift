#if os(macOS)
import AppKit
import OpenUIIntelligentUI
import SwiftUI
import XCTest
@testable import OrdersChat

/// The toolbar's light/dark switch, in the app's window root on the Mac: it starts from the
/// system's setting, and pressing it flips the app's chrome and the answers together. The switch
/// is read through its accessibility label, and what the content draws through the window's pixels.
nonisolated final class AppearanceTests: XCTestCase {
    @MainActor private func show(system: NSAppearance.Name, reply: String = #"root = Text("On its way.")"#) -> ThemedChat {
        let chat = ThemedChat(ScriptedBackend(pieces: [reply]), system: system)
        addTeardownBlock { @MainActor in chat.close() }
        return chat
    }

    @MainActor func testTheSwitchStartsFromALightSystemSetting() {
        let chat = show(system: .aqua)

        XCTAssertNotNil(chat.button("Switch to dark mode"), "\(chat.labels)")
        XCTAssertNil(chat.button("Switch to light mode"))
        chat.assertCanvas(IntelligentTheme.light)
    }

    @MainActor func testTheSwitchStartsFromADarkSystemSetting() {
        let chat = show(system: .darkAqua)

        XCTAssertNotNil(chat.button("Switch to light mode"), "\(chat.labels)")
        XCTAssertNil(chat.button("Switch to dark mode"))
        chat.assertCanvas(IntelligentTheme.dark)
    }

    @MainActor func testPressingTheSwitchFlipsTheAppAndTheAnswers() {
        let chat = show(system: .aqua)
        chat.chat.ask("Where are my orders?")
        chat.chat.settle { chat.chat.model.messages.last?.isStreaming == false }
        chat.assertAnswer("On its way.", drawnIn: IntelligentTheme.light)

        chat.press("Switch to dark mode")

        XCTAssertNotNil(chat.button("Switch to light mode"), "\(chat.labels)")
        chat.assertCanvas(IntelligentTheme.dark)
        chat.assertAnswer("On its way.", drawnIn: IntelligentTheme.dark)

        chat.press("Switch to light mode")

        XCTAssertNotNil(chat.button("Switch to dark mode"), "\(chat.labels)")
        chat.assertCanvas(IntelligentTheme.light)
        chat.assertAnswer("On its way.", drawnIn: IntelligentTheme.light)
    }
}

/// The app's window root (`ChatWindow`) in a titled window whose toolbar shows the SwiftUI toolbar,
/// as the app's window does; `system` stands in for the system's light or dark setting.
@MainActor final class ThemedChat {
    let chat: HostedChat
    private var window: NSWindow { chat.window }

    init(_ backend: ChatBackend, system: NSAppearance.Name) {
        chat = HostedChat(backend)
        window.styleMask = [.titled]
        window.appearance = NSAppearance(named: system)
        let host = NSHostingView(rootView: Root(model: chat.model))
        host.sceneBridgingOptions = .all
        window.contentView = host
        window.setContentSize(NSSize(width: 420, height: 700))
        window.makeKeyAndOrderFront(nil)
        chat.settle(seconds: 0.3)
    }

    func close() { chat.close() }

    /// The window root with the pick in view state, as the app keeps it in scene storage.
    private struct Root: View {
        var model: ChatModel
        @State private var picked: IntelligentUIMode?

        var body: some View { ChatWindow(model: model, picked: $picked) }
    }

    /// Every element of the window, toolbar included, in reading order.
    private func elements() -> [Element] {
        _ = chat.elements() // turns on the accessibility tree
        let app = NSApplication.shared as AnyObject
        let set = NSSelectorFromString("accessibilitySetValue:forAttribute:")
        _ = app.perform(set, with: true, with: "AXEnhancedUserInterface")
        defer { _ = app.perform(set, with: false, with: "AXEnhancedUserInterface") }
        var found: [Element] = []
        func visit(_ node: AnyObject) {
            if node.isAccessibilityHidden?() == true { return }
            found.append(Element(node: node))
            (node.accessibilityChildren?() ?? []).forEach { visit($0 as AnyObject) }
        }
        visit(window)
        return found
    }

    var labels: [String] { elements().compactMap(\.text).filter { !$0.isEmpty } }

    func button(_ label: String) -> Element? {
        elements().first { $0.role == .button && $0.text == label }
    }

    func press(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        guard let button = button(label) else { return XCTFail("no button \"\(label)\" in \(labels)", file: file, line: line) }
        button.press()
        chat.settle(seconds: 0.3)
    }

    /// The window's content as drawn, one pixel per point.
    private func snapshot() -> NSBitmapImageRep? {
        guard let view = window.contentView else { return nil }
        view.layoutSubtreeIfNeeded()
        guard let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds) else { return nil }
        view.cacheDisplay(in: view.bounds, to: rep)
        return rep
    }

    /// The colour at `point` (in the content view's coordinates, top-left origin).
    private func color(_ rep: NSBitmapImageRep, at point: CGPoint) -> ThemeColor? {
        let scale = CGFloat(rep.pixelsWide) / (window.contentView?.bounds.width ?? 1)
        guard let c = rep.colorAt(x: Int(point.x * scale), y: Int(point.y * scale))?.usingColorSpace(.sRGB) else { return nil }
        return ThemeColor(red: c.redComponent, green: c.greenComponent, blue: c.blueComponent, alpha: c.alphaComponent)
    }

    private static func close(_ a: ThemeColor, _ b: ThemeColor, within: Double = 0.06) -> Bool {
        abs(a.red - b.red) < within && abs(a.green - b.green) < within && abs(a.blue - b.blue) < within
    }

    /// The chat's background, an empty stretch at the side of the message list, is `theme`'s canvas.
    func assertCanvas(_ theme: IntelligentTheme, file: StaticString = #filePath, line: UInt = #line) {
        guard let rep = snapshot(), let size = window.contentView?.bounds.size,
              let seen = color(rep, at: CGPoint(x: size.width - 6, y: size.height / 2)) else {
            return XCTFail("no snapshot", file: file, line: line)
        }
        XCTAssertTrue(Self.close(seen, theme.canvas), "canvas \(seen), want \(theme.canvas)", file: file, line: line)
    }

    /// The answer's text `text` is drawn in `theme`'s ink: Intelligent UI follows the switch.
    func assertAnswer(_ text: String, drawnIn theme: IntelligentTheme, file: StaticString = #filePath, line: UInt = #line) {
        guard let element = elements().first(where: { $0.role == .staticText && $0.text == text }),
              let screenFrame = element.node.accessibilityFrame?(), let rep = snapshot(),
              let view = window.contentView else {
            return XCTFail("no answer \"\(text)\" in \(labels)", file: file, line: line)
        }
        let inWindow = window.convertFromScreen(screenFrame)
        var frame = view.convert(inWindow, from: nil)
        if !view.isFlipped { frame.origin.y = view.bounds.height - frame.maxY }
        var inked = false
        for x in stride(from: frame.minX, to: frame.maxX, by: 0.5) where !inked {
            for y in stride(from: frame.minY, to: frame.maxY, by: 0.5) {
                if let seen = color(rep, at: CGPoint(x: x, y: y)), Self.close(seen, theme.ink, within: 0.1) {
                    inked = true
                    break
                }
            }
        }
        XCTAssertTrue(inked, "no \(theme.ink) ink in the answer at \(frame)", file: file, line: line)
    }
}
#endif

// What a hosted window shows as text, read from the rendered view tree instead of from pixels.
// SwiftUI builds its accessibility tree once an assistive client asks for it (here: the
// AXEnhancedUserInterface attribute on the app, switched on for the read and off after). Every drawn
// `Text` and a button's title are elements of that tree, in reading order, with their laid-out
// frames; what is hidden (`.accessibilityHidden`, as the session view hides its content while a
// query has failed) is left out. Each text must have a non-empty frame inside the window, so a text
// that is in the tree but not laid out on screen does not count.
#if os(macOS)
import AppKit
import XCTest

@MainActor
func renderedText(_ window: NSWindow, file: StaticString = #filePath, line: UInt = #line) throws -> [String] {
    let view = try XCTUnwrap(window.contentView, file: file, line: line)
    view.layoutSubtreeIfNeeded()
    let app = NSApplication.shared as AnyObject
    let set = NSSelectorFromString("accessibilitySetValue:forAttribute:")
    _ = app.perform(set, with: true, with: "AXEnhancedUserInterface")
    defer { _ = app.perform(set, with: false, with: "AXEnhancedUserInterface") }
    let bounds = window.convertToScreen(view.convert(view.bounds, to: nil))
    func children(_ node: AnyObject) -> [AnyObject] { (node.accessibilityChildren?() ?? []).map { $0 as AnyObject } }
    // The tree is built on the next turns of the run loop.
    let end = Date().addingTimeInterval(5)
    while children(view).isEmpty && Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
    var lines: [String] = []
    func visit(_ node: AnyObject) {
        if node.isAccessibilityHidden?() == true { return }
        var text: String?
        switch node.accessibilityRole?() {
        case NSAccessibility.Role.staticText?: text = ((node.accessibilityValue as (() -> Any?)?)?() as? String) ?? node.accessibilityLabel?() ?? nil
        case NSAccessibility.Role.button?: text = node.accessibilityLabel?() ?? node.accessibilityTitle?() ?? nil
        default: break
        }
        if let text, !text.isEmpty {
            let frame = node.accessibilityFrame?() ?? .zero
            XCTAssertFalse(frame.isEmpty, "\"\(text)\" has no frame", file: file, line: line)
            XCTAssertTrue(bounds.contains(frame), "\"\(text)\" at \(frame) is not inside the window \(bounds)", file: file, line: line)
            lines.append(text)
        }
        children(node).forEach(visit)
    }
    children(view).forEach(visit)
    return lines
}
#endif

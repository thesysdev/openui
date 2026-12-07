// The real chat view in a window on the Mac, with a scripted backend in place of the network. What
// it shows is read through the accessibility tree (the texts and buttons a user sees, with their
// enabled state), and presses and typing go through the same tree and the text field, so the tests
// drive the view as a user does. Only OpenUI's public API is used.
#if os(macOS)
import AppKit
import SwiftUI
import XCTest
@testable import OrdersChat

/// Replays `script` for each turn and records the history each turn sent.
final class ScriptedBackend: ChatBackend {
    private(set) var requests: [[ChatTurn]] = []
    private let script: ([ChatTurn]) -> AsyncThrowingStream<String, Error>

    init(_ script: @escaping ([ChatTurn]) -> AsyncThrowingStream<String, Error>) {
        self.script = script
    }

    /// Replies with `pieces`, one after another, then ends.
    convenience init(pieces: [String]) {
        self.init { _ in
            AsyncThrowingStream { continuation in
                pieces.forEach { continuation.yield($0) }
                continuation.finish()
            }
        }
    }

    func reply(to history: [ChatTurn]) -> AsyncThrowingStream<String, Error> {
        requests.append(history)
        return script(history)
    }
}

extension String {
    /// The text in pieces of `size` characters, as a model streams it.
    func chunked(_ size: Int) -> [String] {
        stride(from: 0, to: count, by: size).map { start in
            let from = index(startIndex, offsetBy: start)
            let to = index(from, offsetBy: size, limitedBy: endIndex) ?? endIndex
            return String(self[from..<to])
        }
    }
}

/// One element of the window's accessibility tree.
struct Element {
    let node: AnyObject
    var role: NSAccessibility.Role? { node.accessibilityRole?() }
    var identifier: String? { node.accessibilityIdentifier?() }
    var isEnabled: Bool { node.isAccessibilityEnabled?() ?? true }
    /// A text's value, or a button's title.
    var text: String? {
        switch role {
        case .staticText?: return ((node.accessibilityValue as (() -> Any?)?)?() as? String) ?? node.accessibilityLabel?() ?? nil
        case .button?: return node.accessibilityLabel?() ?? node.accessibilityTitle?() ?? nil
        default: return nil
        }
    }

    func press() { _ = node.accessibilityPerformPress?() }
}

/// A borderless window that can take key focus, so presses and keys reach its views.
final class KeyWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}

/// The chat on screen: `ChatView` with a model on `backend`, in a window.
final class HostedChat {
    let model: ChatModel
    let window: NSWindow
    private(set) var openedURLs: [URL] = []

    init(_ backend: ChatBackend, width: CGFloat = 420, height: CGFloat = 900) {
        UserDefaults.standard.set(false, forKey: "NSAutomaticWindowAnimationsEnabled")
        model = ChatModel(backend: backend)
        window = KeyWindow(contentRect: NSRect(x: 0, y: 0, width: width, height: height), styleMask: [.borderless],
                           backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.animationBehavior = .none
        window.contentView = NSHostingView(rootView: ChatView(model: model, openURL: { [weak self] in self?.openedURLs.append($0) })
            .frame(width: width, height: height))
        window.makeKeyAndOrderFront(nil)
        settle(seconds: 0.2)
    }

    func close() { window.close() }

    // MARK: Reading

    /// Every element of the window's accessibility tree, in reading order. Hidden ones are left out.
    func elements() -> [Element] {
        guard let view = window.contentView else { return [] }
        view.layoutSubtreeIfNeeded()
        // SwiftUI builds its accessibility tree once an assistive client asks for it.
        let app = NSApplication.shared as AnyObject
        let set = NSSelectorFromString("accessibilitySetValue:forAttribute:")
        _ = app.perform(set, with: true, with: "AXEnhancedUserInterface")
        defer { _ = app.perform(set, with: false, with: "AXEnhancedUserInterface") }
        func children(_ node: AnyObject) -> [AnyObject] { (node.accessibilityChildren?() ?? []).map { $0 as AnyObject } }
        let end = Date().addingTimeInterval(5)
        while children(view).isEmpty && Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
        var found: [Element] = []
        func visit(_ node: AnyObject) {
            if node.isAccessibilityHidden?() == true { return }
            found.append(Element(node: node))
            children(node).forEach(visit)
        }
        children(view).forEach(visit)
        return found
    }

    /// The texts and button titles on screen, in reading order.
    var texts: [String] { elements().compactMap(\.text).filter { !$0.isEmpty } }

    /// The button titled `title`, if one is on screen.
    func button(_ title: String) -> Element? {
        elements().first { $0.role == .button && $0.text == title }
    }

    /// Whether an element with `identifier` is on screen.
    func shows(identifier: String) -> Bool {
        elements().contains { $0.identifier == identifier }
    }

    // MARK: Acting

    /// Presses the button titled `title`.
    func press(_ title: String, file: StaticString = #filePath, line: UInt = #line) {
        guard let button = button(title) else {
            return XCTFail("no button \"\(title)\" in \(texts)", file: file, line: line)
        }
        button.press()
        settle(seconds: 0.1)
    }

    /// Types `text` into the chat's input or a field with the given accessibility label.
    func type(_ text: String, fieldLabel: String? = nil, file: StaticString = #filePath, line: UInt = #line) {
        if let fieldLabel {
            guard let field = elements().first(where: {
                $0.role == .textField && $0.node.accessibilityLabel?() == fieldLabel
            }), let frame = field.node.accessibilityFrame?() else {
                return XCTFail("no text field labeled \"\(fieldLabel)\"", file: file, line: line)
            }
            let point = window.convertPoint(fromScreen: NSPoint(x: frame.midX, y: frame.midY))
            for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
                if let event = NSEvent.mouseEvent(with: type, location: point, modifierFlags: [],
                                                  timestamp: ProcessInfo.processInfo.systemUptime,
                                                  windowNumber: window.windowNumber, context: nil, eventNumber: 0,
                                                  clickCount: 1, pressure: 1) {
                    window.sendEvent(event)
                }
            }
            settle(seconds: 0.1)
        } else if let field = Self.find(NSTextField.self, in: window.contentView) {
            window.makeFirstResponder(field)
        } else {
            return XCTFail("no text field on screen", file: file, line: line)
        }
        guard let editor = window.firstResponder as? NSTextView else {
            return XCTFail("the text field takes no input", file: file, line: line)
        }
        editor.insertText(text, replacementRange: editor.selectedRange())
        settle(seconds: 0.1)
    }

    /// Types `text` and presses Send.
    func ask(_ text: String, file: StaticString = #filePath, line: UInt = #line) {
        type(text, file: file, line: line)
        press("Send", file: file, line: line)
    }

    // MARK: Waiting

    /// Runs the main run loop until `done` holds, for at most `timeout` seconds; the assertion
    /// after it reports a timeout.
    func settle(until done: () -> Bool, timeout: Double = 5) {
        let end = Date().addingTimeInterval(timeout)
        while !done() && Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
    }

    func settle(seconds: Double) { RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }

    private static func find<T: NSView>(_ type: T.Type, in root: NSView?) -> T? {
        guard let root else { return nil }
        if let match = root as? T { return match }
        for child in root.subviews { if let match = find(type, in: child) { return match } }
        return nil
    }
}
#endif

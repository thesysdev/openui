// Draws an OpenUI Lang program with the Intelligent UI library (OpenUISession + OpenUIView) and
// reads back what it drew: the components that mounted, their presses and fields, the text on
// screen, the state and the action events. The session and the render observer are the runtime's
// internals, so this file imports OpenUI with `@testable`.
#if os(macOS)
import AppKit
@testable import OpenUI
import SwiftUI
import CoreML
import Vision
import XCTest
@testable import OpenUIIntelligentUI
@testable import OpenUIApp
import OpenUIIntelligentUIApp

/// What the renderer told the observer.
@MainActor
final class Recorder: OpenUIRenderObserver {
    var mounts: [String: Int] = [:]
    var rendered: [OpenUIRenderedNode] = []
    /// The mounted nodes, by identity, in mount order.
    var nodes: [OpenUINodeID: OpenUINodeInfo] = [:]
    var order: [OpenUINodeID] = []
    /// Each component's box, in `OpenUILayoutReport.coordinateSpace` (the window's content, top left).
    var frames: [OpenUINodeID: CGRect] = [:]
    func didRender(_ node: OpenUIRenderedNode) { rendered.append(node) }
    func didMount(_ node: OpenUINodeInfo) {
        mounts[node.typeName, default: 0] += 1
        if nodes[node.id] == nil { order.append(node.id) }
        nodes[node.id] = node
    }
    func didUnmount(_ node: OpenUINodeInfo) { mounts[node.typeName, default: 0] -= 1 }
    var observesLayout: Bool { true }
    func didLayout(_ report: OpenUILayoutReport) {
        guard report.part == .box else { return }
        frames[report.node] = report.frame
    }
}

/// A borderless window that can take key focus, so presses and keys reach its views.
final class KeyWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}

/// One program on screen.
@MainActor
final class Drawn {
    let session: OpenUISession
    let window: NSWindow
    let recorder: Recorder
    init(_ source: String, library: OpenUILibrary = IntelligentUI.library, width: CGFloat = 390, height: CGFloat = 800,
         colorScheme: ColorScheme = .light, streaming: Bool = false, reduceMotion: Bool? = nil,
         scrollAnchor: UnitPoint? = nil,
         environment: @escaping (inout EnvironmentValues) -> Void = { _ in }) {
        TestWindows.quiet
        recorder = Recorder()
        let box = EventBox()
        session = OpenUISession(library: library, onAction: { box.events.append($0) })
        session.update(source: source, isStreaming: streaming)
        window = KeyWindow(contentRect: NSRect(x: 0, y: 0, width: width, height: height), styleMask: [.borderless],
                           backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.animationBehavior = .none
        window.appearance = NSAppearance(named: colorScheme == .dark ? .darkAqua : .aqua)
        // `scrollAnchor`: the default scroll anchor of the host around the page, as a chat list that
        // opens at its newest message sets (`.defaultScrollAnchor(.bottom)`).
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).openUIRenderObserver(recorder)
            .defaultScrollAnchor(scrollAnchor)
            .frame(width: width, height: height, alignment: .topLeading)
            .coordinateSpace(.named(OpenUILayoutReport.coordinateSpace))
            .background(colorScheme == .dark ? SwiftUI.Color.black : SwiftUI.Color.white)
            .environment(\.colorScheme, colorScheme)
            .environment(\.reduceMotionOverride, reduceMotion)
            .transformEnvironment(\.self, transform: environment)
            .environment(\.openURL, OpenURLAction { url in
                box.urls.append(url)
                return .handled
            })
            .environment(\.codePasteboard, CodePasteboard { text in
                box.copied.append(text)
                return box.pasteboardWorks
            }))
        window.makeKeyAndOrderFront(nil)
        eventBox = box
        settle()
    }

    private let eventBox: EventBox

    /// The action events so far.
    var actions: [OpenUIActionEvent] { eventBox.events }

    /// The URLs the views opened (SwiftUI's `openURL`), in order.
    var openedURLs: [URL] { eventBox.urls }

    /// The texts Code's Copy wrote, in order; `pasteboardWorks` false makes
    /// each write fail.
    var copied: [String] { eventBox.copied }
    var pasteboardWorks: Bool {
        get { eventBox.pasteboardWorks }
        set { eventBox.pasteboardWorks = newValue }
    }

    func settle(_ seconds: Double = 0.3) { RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }

    /// Replace the program (a streamed update when `streaming`).
    func update(_ source: String, streaming: Bool = false) {
        session.update(source: source, isStreaming: streaming)
        settle()
    }

    /// How many of each component are on screen.
    var mounted: [String: Int] { recorder.mounts.filter { $0.value > 0 } }

    /// Every component type that mounted at some point, including those unmounted since.
    var everMounted: Set<String> { Set(recorder.nodes.values.map(\.typeName)) }

    /// The window's text, by OCR.
    func visibleText() throws -> [String] {
        let view = try XCTUnwrap(window.contentView)
        view.layoutSubtreeIfNeeded()
        let rep = try testBitmap(view)
        view.cacheDisplay(in: view.bounds, to: rep)
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.readOnTheCPU()
        request.usesLanguageCorrection = false
        try VNImageRequestHandler(cgImage: try XCTUnwrap(rep.cgImage), orientation: .up).perform([request])
        return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    }

    /// SwiftUI on macOS 26 uses NSTextField for selectable text. Its accessibility
    /// value may live on the cell instead of the enclosing view.
    private func displayedText(_ view: NSView) -> String? {
        view.accessibilityValue() as? String ?? (view as? NSTextField)?.stringValue
    }

    /// The native text view (selectable text) that shows exactly `text`,
    /// else the first whose text contains it.
    func textView(_ text: String) throws -> NSView {
        let root = try XCTUnwrap(window.contentView)
        root.layoutSubtreeIfNeeded()
        var views: [NSView] = []
        var pending = [root]
        while let view = pending.popLast() {
            if let value = displayedText(view), value.contains(text) { views.append(view) }
            pending.append(contentsOf: view.subviews.reversed())
        }
        if let exact = views.first(where: { displayedText($0) == text }) { return exact }
        if let first = views.first { return first }
        throw LookupError(description: "no text view shows \(text)")
    }

    /// The attributed text of the native text view that shows `text`: its
    /// links, fonts and colours.
    func accessibleText(_ text: String) throws -> NSAttributedString {
        let view = try textView(text)
        if let field = view as? NSTextField { return field.attributedStringValue }
        let value = view.accessibilityValue() as? String ?? text
        return try XCTUnwrap(view.accessibilityAttributedString(for: NSRange(location: 0, length: value.utf16.count)))
    }

    /// The box of the native text view that shows `text`, in the window's content (top left).
    func textFrame(_ text: String) throws -> CGRect {
        let view = try textView(text)
        let rect = view.convert(view.bounds, to: nil)
        return CGRect(x: rect.minX, y: window.frame.height - rect.maxY, width: rect.width, height: rect.height)
    }

    /// The scroll views on screen, in view-tree order.
    func scrollViews() throws -> [NSScrollView] {
        let root = try XCTUnwrap(window.contentView)
        root.layoutSubtreeIfNeeded()
        var found: [NSScrollView] = []
        var pending = [root]
        while let view = pending.popLast() {
            if let scroll = view as? NSScrollView { found.append(scroll) }
            pending.append(contentsOf: view.subviews.reversed())
        }
        return found
    }

    /// The links of the native text view that shows `text`.
    func links(in text: String) throws -> [URL] {
        let attributed = try accessibleText(text)
        var links: [URL] = []
        attributed.enumerateAttribute(.link, in: NSRange(location: 0, length: attributed.length)) { value, _, _ in
            if let url = value as? URL { links.append(url) } else if let s = value as? String, let url = URL(string: s) { links.append(url) }
        }
        return links
    }

    /// The box of the first OCR'd occurrence of `word`, in the window's content (top left).
    func textBox(_ word: String) throws -> CGRect {
        let view = try XCTUnwrap(window.contentView)
        view.layoutSubtreeIfNeeded()
        let rep = try XCTUnwrap(view.bitmapImageRepForCachingDisplay(in: view.bounds))
        view.cacheDisplay(in: view.bounds, to: rep)
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.readOnTheCPU()
        request.usesLanguageCorrection = false
        try VNImageRequestHandler(cgImage: try XCTUnwrap(rep.cgImage), orientation: .up).perform([request])
        let size = view.bounds.size
        for observation in request.results ?? [] {
            guard let candidate = observation.topCandidates(1).first,
                  let range = candidate.string.range(of: word),
                  let box = try candidate.boundingBox(for: range)?.boundingBox else { continue }
            return CGRect(x: box.minX * size.width, y: (1 - box.maxY) * size.height,
                          width: box.width * size.width, height: box.height * size.height)
        }
        throw LookupError(description: "no \(word) in \(try visibleText())")
    }

    /// The window's pixels.
    func bitmap() throws -> NSBitmapImageRep {
        let view = try XCTUnwrap(window.contentView)
        view.layoutSubtreeIfNeeded()
        let rep = try testBitmap(view)
        view.cacheDisplay(in: view.bounds, to: rep)
        return rep
    }

    // MARK: Layout

    /// The root component.
    var root: OpenUINodeInfo? {
        let children = Set(recorder.nodes.values.flatMap { info in
            info.slots.flatMap { $0.items.joined() }.compactMap { entry -> OpenUINodeID? in
                if case .child(let c) = entry { return c.id }
                return nil
            }
        })
        return recorder.order.first { !children.contains($0) }.flatMap { recorder.nodes[$0] }
    }

    /// The component at a path of child indices from the root: `node(1, 0)` is the root's second
    /// component child's first component child (text entries are not counted; slots in order).
    func node(_ path: Int...) -> OpenUINodeInfo? { node(at: path) }

    func node(at path: [Int]) -> OpenUINodeInfo? {
        var info = root
        for index in path {
            let children = info?.slots.flatMap { $0.items.joined() }.compactMap { entry -> OpenUINodeInfo? in
                if case .child(let c) = entry { return c }
                return nil
            } ?? []
            guard children.indices.contains(index) else { return nil }
            info = children[index]
        }
        return info
    }

    /// The laid-out box of the component at `path` (see `node`), in the window's content (top left).
    func frame(_ path: Int...) throws -> CGRect {
        guard let id = node(at: path)?.id, let frame = recorder.frames[id] else { throw LayoutLookupError(path: path) }
        return frame
    }

    /// The boxes of every mounted component of a type, in mount order.
    func frames(_ typeName: String) -> [CGRect] {
        recorder.order.filter { recorder.nodes[$0]?.typeName == typeName }.compactMap { recorder.frames[$0] }
    }

    // MARK: Pixels and input

    /// Whether anything darker than the light page is drawn in a rectangle
    /// of the window's content (top left).
    func hasInk(_ rect: CGRect) throws -> Bool {
        let rep = try bitmap()
        let scale = CGFloat(rep.pixelsWide) / window.frame.width
        let pixels = rect.applying(CGAffineTransform(scaleX: scale, y: scale)).integral
        let rows = max(0, Int(pixels.minY))..<max(0, min(rep.pixelsHigh, Int(pixels.maxY)))
        let columns = max(0, Int(pixels.minX))..<max(0, min(rep.pixelsWide, Int(pixels.maxX)))
        guard !rows.isEmpty, !columns.isEmpty else { return false }
        return rows.contains { y in
            columns.contains { x in
                (rep.colorAt(x: x, y: y)?.usingColorSpace(.sRGB)?.redComponent ?? 1) < 0.8
            }
        }
    }

    /// Whether `word`'s line starts its ink at `x`: none in the 4 points
    /// before it, some in the 4 points after.
    func word(_ word: String, startsAt x: CGFloat) throws -> Bool {
        let box = try textBox(word).insetBy(dx: 0, dy: 2)
        return try !hasInk(CGRect(x: x - 4.5, y: box.minY, width: 4, height: max(1, box.height)))
            && hasInk(CGRect(x: x, y: box.minY, width: 4, height: max(1, box.height)))
    }

    /// The colour at a point of the window's content (top left), as 8-bit sRGB components.
    func pixel(_ x: CGFloat, _ y: CGFloat) throws -> Pixel { try pixelOf(window, x, y) }

    /// A left click at a point of the window's content (top left).
    func click(_ x: CGFloat, _ y: CGFloat) {
        let location = NSPoint(x: x, y: window.frame.height - y)
        for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
            if let event = NSEvent.mouseEvent(with: type, location: location, modifierFlags: [],
                                              timestamp: ProcessInfo.processInfo.systemUptime,
                                              windowNumber: window.windowNumber, context: nil, eventNumber: 0,
                                              clickCount: 1, pressure: 1) {
                window.sendEvent(event)
            }
        }
        settle()
    }

    /// The pointer leaves the window. The test window sits in a corner of the screen, and the
    /// real pointer may be resting over it: this puts the views in the state of no pointer.
    func unhover() {
        var pending = [window.contentView].compactMap { $0 }
        while let view = pending.popLast() {
            for area in view.trackingAreas {
                guard let owner = area.owner as? NSResponder else { continue }
                let number = Int(bitPattern: Unmanaged.passUnretained(area).toOpaque())
                if let exited = NSEvent.enterExitEvent(with: .mouseExited, location: NSPoint(x: -100, y: -100),
                    modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                    windowNumber: window.windowNumber, context: nil, eventNumber: 0, trackingNumber: number,
                    userData: nil) {
                    owner.mouseExited(with: exited)
                }
            }
            pending.append(contentsOf: view.subviews)
        }
        settle()
    }

    /// The pointer moves to a point of the window's content (top left). A window that is not
    /// under the real pointer gets no tracking events, so each tracking area's owner is told.
    func hover(_ x: CGFloat, _ y: CGFloat) {
        let location = NSPoint(x: x, y: window.frame.height - y)
        var pending = [window.contentView].compactMap { $0 }
        while let view = pending.popLast() {
            for area in view.trackingAreas {
                guard let owner = area.owner as? NSResponder else { continue }
                let number = Int(bitPattern: Unmanaged.passUnretained(area).toOpaque())
                if let entered = NSEvent.enterExitEvent(with: .mouseEntered, location: location, modifierFlags: [],
                    timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil,
                    eventNumber: 0, trackingNumber: number, userData: nil) {
                    owner.mouseEntered(with: entered)
                }
                if let moved = NSEvent.mouseEvent(with: .mouseMoved, location: location, modifierFlags: [],
                    timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil,
                    eventNumber: 0, clickCount: 0, pressure: 0) {
                    owner.mouseMoved(with: moved)
                }
            }
            pending.append(contentsOf: view.subviews)
        }
        settle()
    }

    /// A key press in the window (`keyCode` as AppKit numbers keys: 53 is Escape).
    func key(_ keyCode: UInt16, characters: String, in target: NSWindow? = nil) {
        let window = target ?? self.window
        for type in [NSEvent.EventType.keyDown, .keyUp] {
            if let event = NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [], timestamp: 0,
                                            windowNumber: window.windowNumber, context: nil, characters: characters,
                                            charactersIgnoringModifiers: characters, isARepeat: false, keyCode: keyCode) {
                window.sendEvent(event)
            }
        }
        settle()
    }

    /// The message state: `$variables`, form entries and page-level fields.
    var state: OpenUIState { session.state }

    /// The window's text, by OCR (empty when it cannot be read).
    var screenText: [String] { (try? visibleText()) ?? [] }

    /// Types `text` into the focused view, one key press per character.
    func type(_ text: String) {
        for character in text {
            key(0, characters: String(character))
        }
    }

    /// The boxes of every mounted component of a type, top to bottom, then left to right.
    func placed(_ typeName: String) -> [CGRect] {
        frames(typeName).sorted { ($0.minY, $0.minX) < ($1.minY, $1.minX) }
    }

    /// Clicks the middle of the `index`th component of a type, top to bottom, then left to right.
    func click(_ typeName: String, _ index: Int = 0) throws {
        let frames = placed(typeName)
        guard frames.indices.contains(index) else { throw LookupError(description: "no \(typeName) #\(index) in \(mounted)") }
        click(frames[index].midX, frames[index].midY)
    }

    /// Puts the keyboard focus in the `index`th field of a type (Input or TextArea): clicks its
    /// control `y` points under the top of its box (48: the middle of a labelled Input's control).
    /// A synthesized click does not reach TextArea's text view and can block waiting for mouseUp
    /// in Input. Make the native text control the first responder, as a click would.
    func focus(_ typeName: String, _ index: Int = 0, y: CGFloat = 48) throws {
        let frames = placed(typeName)
        guard frames.indices.contains(index) else { throw LookupError(description: "no \(typeName) #\(index) in \(mounted)") }
        guard typeName == "TextArea" || typeName == "Input" else { return click(frames[index].midX, frames[index].minY + y) }
        let point = NSPoint(x: frames[index].midX, y: window.frame.height - frames[index].minY - y)
        let view = try XCTUnwrap(window.contentView?.hitTest(point))
        XCTAssertTrue(window.makeFirstResponder(view))
        if typeName == "Input" { (window.firstResponder as? NSTextView)?.moveToEndOfDocument(nil) }
        settle()
    }

    /// The popover panels open besides the test's own window.
    var panels: [NSWindow] {
        NSApp.windows.filter { $0 !== window && $0.isVisible && $0.className.contains("Popover") }
    }

    /// A left click at a point of another window's content (top left), such as a panel.
    func click(_ x: CGFloat, _ y: CGFloat, in target: NSWindow) {
        let location = NSPoint(x: x, y: target.frame.height - y)
        for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
            if let event = NSEvent.mouseEvent(with: type, location: location, modifierFlags: [],
                                              timestamp: ProcessInfo.processInfo.systemUptime,
                                              windowNumber: target.windowNumber, context: nil, eventNumber: 0,
                                              clickCount: 1, pressure: 1) {
                target.sendEvent(event)
            }
        }
        settle()
    }

    /// Clicks the middle of the first OCR'd occurrence of `word` in a window (the test's own by default).
    func click(text word: String, in target: NSWindow? = nil) throws {
        let target = target ?? window
        let view = try XCTUnwrap(target.contentView)
        view.layoutSubtreeIfNeeded()
        let rep = try testBitmap(view)
        view.cacheDisplay(in: view.bounds, to: rep)
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.readOnTheCPU()
        request.usesLanguageCorrection = false
        try VNImageRequestHandler(cgImage: try XCTUnwrap(rep.cgImage), orientation: .up).perform([request])
        let size = view.bounds.size
        for observation in request.results ?? [] {
            guard let candidate = observation.topCandidates(1).first, let range = candidate.string.range(of: word),
                  let box = try candidate.boundingBox(for: range)?.boundingBox else { continue }
            return click(box.midX * size.width, (1 - box.midY) * size.height, in: target)
        }
        throw LookupError(description: "no \(word) in \(try recognizedText(in: target))")
    }

    deinit {
        MainActor.assumeIsolated {
            window.contentView = nil
            window.close()
        }
    }
}

/// One pixel as 8-bit sRGB components.
struct Pixel: Equatable, CustomStringConvertible {
    let r: Int, g: Int, b: Int, a: Int
    var description: String { "rgba(\(r), \(g), \(b), \(a))" }

    /// Each component within `tolerance` of the other's.
    func isClose(to other: Pixel, within tolerance: Int = 2) -> Bool {
        abs(r - other.r) <= tolerance && abs(g - other.g) <= tolerance && abs(b - other.b) <= tolerance
            && abs(a - other.a) <= tolerance
    }
}

/// Keep thin strokes and small OCR targets measurable on 1x virtual displays.
@MainActor
private func testBitmap(_ view: NSView) throws -> NSBitmapImageRep {
    let size = view.bounds.size
    guard view.window?.backingScaleFactor == 1 else {
        return try XCTUnwrap(view.bitmapImageRepForCachingDisplay(in: view.bounds))
    }
    let bitmap = try XCTUnwrap(NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: Int(size.width * 2), pixelsHigh: Int(size.height * 2),
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0))
    bitmap.size = size
    return bitmap
}

/// The colour at a point of a window's content (top left).
@MainActor
func pixelOf(_ window: NSWindow, _ x: CGFloat, _ y: CGFloat) throws -> Pixel {
    let view = try XCTUnwrap(window.contentView)
    view.layoutSubtreeIfNeeded()
    let rep = try testBitmap(view)
    view.cacheDisplay(in: view.bounds, to: rep)
    let scale = CGFloat(rep.pixelsWide) / view.bounds.width
    let color = try XCTUnwrap(rep.colorAt(x: Int(x * scale), y: Int(y * scale))?.usingColorSpace(.sRGB))
    return Pixel(r: Int((color.redComponent * 255).rounded()), g: Int((color.greenComponent * 255).rounded()),
                 b: Int((color.blueComponent * 255).rounded()), a: Int((color.alphaComponent * 255).rounded()))
}

/// A colour painted over a background the way the harness's windows paint, read back as a pixel:
/// what a view filled with it shows.
@MainActor
func swatch(_ color: ThemeColor, over background: SwiftUI.Color) throws -> Pixel {
    TestWindows.quiet
    let window = KeyWindow(contentRect: NSRect(x: 0, y: 0, width: 20, height: 20), styleMask: [.borderless],
                           backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = NSHostingView(rootView: ZStack { background; color.color }.frame(width: 20, height: 20))
    window.orderFront(nil)
    defer { window.orderOut(nil) }
    RunLoop.main.run(until: Date().addingTimeInterval(0.05))
    return try pixelOf(window, 10, 10)
}

struct LookupError: Error, CustomStringConvertible {
    let description: String
}

struct LayoutLookupError: Error, CustomStringConvertible {
    let path: [Int]
    var description: String { "no laid-out component at \(path)" }
}

/// The text a window shows, by OCR.
@MainActor
func recognizedText(in window: NSWindow) throws -> [String] {
    let view = try XCTUnwrap(window.contentView)
    view.layoutSubtreeIfNeeded()
    let rep = try testBitmap(view)
    view.cacheDisplay(in: view.bounds, to: rep)
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.readOnTheCPU()
    request.usesLanguageCorrection = false
    try VNImageRequestHandler(cgImage: try XCTUnwrap(rep.cgImage), orientation: .up).perform([request])
    return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
}

@MainActor
private final class EventBox {
    var events: [OpenUIActionEvent] = []
    var urls: [URL] = []
    var copied: [String] = []
    var pasteboardWorks = true
}
extension OpenUIActionContext {
    /// The value of the field `name` of this event's form, unwrapped from `{value: ...}` (nil when
    /// the form has no such field).
    func fieldValue(_ name: String) -> OpenUIValue? {
        guard let formName, let form = formState?[formName], let entry = form[key: name] else { return nil }
        return entry[key: "value"] ?? entry
    }
}
/// AppKit animates every window that opens or closes (a menu, a popover, a calendar) on a thread
/// of its own, which in a test process never ends. Sixty-four of them use up the threads Vision
/// needs, and the next text recognition waits for ever. No window animates in the tests.
@MainActor
enum TestWindows {
    static let quiet: Void = UserDefaults.standard.set(false, forKey: "NSAutomaticWindowAnimationsEnabled")
}

extension VNRecognizeTextRequest {
    /// Read on the CPU. The neural engine's service can stop answering, and a request sent to it
    /// then waits for ever, which hangs the whole test run.
    func readOnTheCPU() {
        guard let stages = try? supportedComputeStageDevices else { return }
        for (stage, devices) in stages {
            let cpu = devices.first { if case .cpu = $0 { true } else { false } }
            if let cpu { setComputeDevice(cpu, for: stage) }
        }
    }
}
#endif

// Draws an OpenUI Lang program with the Intelligent UI library through the public API
// (OpenUISession + OpenUIView), as an app does, and reads back what it drew: the components that
// mounted, their presses and fields, the text on screen, the state and the action events.
#if os(macOS)
import AppKit
import OpenUI
import SwiftUI
import Vision
import XCTest
@testable import OpenUIIntelligentUI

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
         colorScheme: ColorScheme = .light, streaming: Bool = false, reduceMotion: Bool? = nil) {
        recorder = Recorder()
        let box = EventBox()
        session = OpenUISession(library: library, onAction: { box.events.append($0) })
        session.update(source: source, isStreaming: streaming)
        window = KeyWindow(contentRect: NSRect(x: 0, y: 0, width: width, height: height), styleMask: [.borderless],
                           backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.appearance = NSAppearance(named: colorScheme == .dark ? .darkAqua : .aqua)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).openUIRenderObserver(recorder)
            .frame(width: width, height: height, alignment: .topLeading)
            .coordinateSpace(.named(OpenUILayoutReport.coordinateSpace))
            .background(colorScheme == .dark ? SwiftUI.Color.black : SwiftUI.Color.white)
            .environment(\.colorScheme, colorScheme)
            .environment(\.reduceMotionOverride, reduceMotion))
        window.makeKeyAndOrderFront(nil)
        eventBox = box
        settle()
    }

    private let eventBox: EventBox

    /// The action events so far.
    var actions: [OpenUIActionEvent] { eventBox.events }

    func settle(_ seconds: Double = 0.3) { RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }

    /// Replace the program (a streamed update when `streaming`).
    func update(_ source: String, streaming: Bool = false) {
        session.update(source: source, isStreaming: streaming)
        settle()
    }

    /// How many of each component are on screen.
    var mounted: [String: Int] { recorder.mounts.filter { $0.value > 0 } }

    /// The window's text, by OCR.
    func visibleText() throws -> [String] {
        let view = try XCTUnwrap(window.contentView)
        view.layoutSubtreeIfNeeded()
        let rep = try XCTUnwrap(view.bitmapImageRepForCachingDisplay(in: view.bounds))
        view.cacheDisplay(in: view.bounds, to: rep)
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        try VNImageRequestHandler(cgImage: try XCTUnwrap(rep.cgImage), orientation: .up).perform([request])
        return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    }

    /// The window's pixels.
    func bitmap() throws -> NSBitmapImageRep {
        let view = try XCTUnwrap(window.contentView)
        view.layoutSubtreeIfNeeded()
        let rep = try XCTUnwrap(view.bitmapImageRepForCachingDisplay(in: view.bounds))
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

    /// The colour at a point of the window's content (top left), as 8-bit sRGB components.
    func pixel(_ x: CGFloat, _ y: CGFloat) throws -> Pixel { try pixelOf(window, x, y) }

    /// A left click at a point of the window's content (top left).
    func click(_ x: CGFloat, _ y: CGFloat) {
        let location = NSPoint(x: x, y: window.frame.height - y)
        for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
            if let event = NSEvent.mouseEvent(with: type, location: location, modifierFlags: [], timestamp: 0,
                                              windowNumber: window.windowNumber, context: nil, eventNumber: 0,
                                              clickCount: 1, pressure: 1) {
                window.sendEvent(event)
            }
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

    deinit { MainActor.assumeIsolated { window.orderOut(nil) } }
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

/// The colour at a point of a window's content (top left).
@MainActor
func pixelOf(_ window: NSWindow, _ x: CGFloat, _ y: CGFloat) throws -> Pixel {
    let view = try XCTUnwrap(window.contentView)
    view.layoutSubtreeIfNeeded()
    let rep = try XCTUnwrap(view.bitmapImageRepForCachingDisplay(in: view.bounds))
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
    let window = KeyWindow(contentRect: NSRect(x: 0, y: 0, width: 20, height: 20), styleMask: [.borderless],
                           backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = NSHostingView(rootView: ZStack { background; color.color }.frame(width: 20, height: 20))
    window.orderFront(nil)
    defer { window.orderOut(nil) }
    RunLoop.main.run(until: Date().addingTimeInterval(0.05))
    return try pixelOf(window, 10, 10)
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
    let rep = try XCTUnwrap(view.bitmapImageRepForCachingDisplay(in: view.bounds))
    view.cacheDisplay(in: view.bounds, to: rep)
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    try VNImageRequestHandler(cgImage: try XCTUnwrap(rep.cgImage), orientation: .up).perform([request])
    return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
}

@MainActor
private final class EventBox {
    var events: [OpenUIActionEvent] = []
}
#endif

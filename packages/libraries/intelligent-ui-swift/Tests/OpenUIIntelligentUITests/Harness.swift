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
    func didRender(_ node: OpenUIRenderedNode) { rendered.append(node) }
    func didMount(_ node: OpenUINodeInfo) { mounts[node.typeName, default: 0] += 1 }
    func didUnmount(_ node: OpenUINodeInfo) { mounts[node.typeName, default: 0] -= 1 }
}

/// One program on screen.
@MainActor
final class Drawn {
    let session: OpenUISession
    let window: NSWindow
    let recorder: Recorder
    init(_ source: String, library: OpenUILibrary = IntelligentUI.library, width: CGFloat = 390, height: CGFloat = 800,
         colorScheme: ColorScheme = .light, streaming: Bool = false) {
        recorder = Recorder()
        let box = EventBox()
        session = OpenUISession(library: library, onAction: { box.events.append($0) })
        session.update(source: source, isStreaming: streaming)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: width, height: height), styleMask: [.borderless],
                          backing: .buffered, defer: false)
        window.appearance = NSAppearance(named: colorScheme == .dark ? .darkAqua : .aqua)
        window.contentView = NSHostingView(rootView: OpenUIView(session: session).openUIRenderObserver(recorder)
            .frame(width: width, height: height, alignment: .topLeading)
            .background(colorScheme == .dark ? SwiftUI.Color.black : SwiftUI.Color.white)
            .environment(\.colorScheme, colorScheme))
        window.orderFront(nil)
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

    deinit { MainActor.assumeIsolated { window.orderOut(nil) } }
}

@MainActor
private final class EventBox {
    var events: [OpenUIActionEvent] = []
}
#endif

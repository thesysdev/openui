// The generic driver: runs one scenario of scenarios.json through OpenUIView (the public
// `OpenUIView(text, isStreaming:, state:)` with its modifiers) in a window, step by step as
// capture.mjs runs react-lang's Renderer, and records the same observations: the tree and text per
// step (the components report what they drew through a preference), and every onError, onAction,
// onStateUpdate, tool call, function call and probe transition.
#if os(macOS)
import AppKit
import Foundation
@testable import OpenUI
@testable import OpenUILang
import SwiftUI

/// The observations of one run, in capture.mjs's shapes.
struct NativeRun {
    struct Step {
        let label: String
        let isStreaming: Bool
        let tree: [Any]
        let text: String
        let result: String?
    }
    var steps: [Step] = []
    var events: [[String: Any]] = []
    var functionCalls: [(String, Any)] = []
}

/// The mount's settle (ms, before scaling) where react's capture holds what happened during its
/// first render's own time (act() plus jsdom's first render took longer than the step's 15 ms):
/// a 20 ms failure inside react's mount step; an immediate refresh-interval fetch at scale 1.
let mountSettle: [String: Double] = [
    "loading-failed-query": 30,
    "tools-refresh-interval": 40,
]

@MainActor
final class ScenarioRunner {
    let scn: [String: Any]
    let library: OpenUILibrary
    var text = ""
    var streaming = false
    var state = OpenUIState([:])
    var lastState: OpenUIState?
    var toolSpec: [String: Any]?
    var tools: OpenUITools?
    var window: NSWindow?
    var host: NSHostingView<AnyView>?

    /// Real time is scaled (settles, waits and tool delays alike) so the native runtime's own
    /// scheduling (task hops, view updates) fits inside a step as react's act() flushes promises;
    /// OPENUI_CONTRACT_TIME_SCALE (default 3). A refresh interval is written in seconds in the
    /// program and cannot scale: tools-refresh-interval runs at 1.
    let scale: Double

    init(_ scn: [String: Any], library: OpenUILibrary) {
        self.scn = scn
        self.library = library
        let id = scn["id"] as? String ?? ""
        scale = id == "tools-refresh-interval" ? 1 : Double(ProcessInfo.processInfo.environment["OPENUI_CONTRACT_TIME_SCALE"] ?? "") ?? 3
        toolSpec = scn["tools"] as? [String: Any]
        if scn["toolProvider"] is NSNull { toolSpec = nil }
        let scale = self.scale
        tools = toolSpec.map { buildTools($0, scale: scale) }
        if let initial = scn["initialState"] { state = try! OpenUIState(json: jsonText(initial)) }
    }

    func rootView() -> AnyView {
        let me = self
        var view = AnyView(
            OpenUIView(text, isStreaming: streaming, state: Binding(get: { me.state }, set: { me.stateUpdated($0) }))
                .openUILibrary(library)
                .onOpenUIAction { event in
                    CRec.record("onAction", ["event": [
                        "type": event.type, "params": cplain(cvalue(event.params)),
                        "humanFriendlyMessage": event.humanFriendlyMessage,
                        "formName": event.formName ?? NSNull(),
                        "formState": event.formState.map { cplain(cvalue(OpenUIValue(.object($0.object)))) } ?? NSNull(),
                    ] as [String: Any]])
                }
                .onOpenUIError { errors in
                    CRec.record("onError", ["codes": errors.map(\.code.rawValue), "errors": errors.map(errorJSON)])
                })
        if let tools { view = AnyView(view.openUITools(tools)) }
        return AnyView(
            view
                .environment(\.openURL, OpenURLAction { url in
                    MainActor.assumeIsolated {
                        CRec.record("onAction", ["event": ["type": "open_url", "params": ["url": url.absoluteString],
                                                           "humanFriendlyMessage": "", "formName": NSNull(),
                                                           "formState": "<not observable: openURL>"] as [String: Any]])
                    }
                    return .handled
                })
                .frame(width: 358, alignment: .topLeading)
                .onPreferenceChange(CTreeKey.self) { tree in MainActor.assumeIsolated { CRec.tree = tree } })
    }

    func stateUpdated(_ next: OpenUIState) {
        state = next
        lastState = next
        CRec.record("onStateUpdate", ["state": cplain(cvalue(OpenUIValue(.object(next.object))))])
    }

    /// A window with nothing in it yet (its creation is not part of the first step's time).
    func prepareWindow() {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 1600), styleMask: [.borderless],
                              backing: .buffered, defer: false)
        let host = NSHostingView(rootView: AnyView(EmptyView()))
        window.contentView = host
        window.orderFront(nil)
        self.window = window
        self.host = host
        settle(20)
    }

    func render() {
        if let host {
            host.rootView = rootView()
        } else {
            let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 1600), styleMask: [.borderless],
                                  backing: .buffered, defer: false)
            let host = NSHostingView(rootView: rootView())
            window.contentView = host
            window.orderFront(nil)
            self.window = window
            self.host = host
        }
    }

    func unmount() {
        // The view leaves the SwiftUI hierarchy first (as a parent dropping it would), then the window goes.
        host?.rootView = AnyView(EmptyView())
        settle(1)
        window?.contentView = nil
        window?.orderOut(nil)
        host = nil
        window = nil
        CRec.tree = []
    }

    func settle(_ ms: Double) {
        let end = Date().addingTimeInterval(ms / 1000)
        repeat {
            RunLoop.main.run(mode: .default, before: min(end, Date().addingTimeInterval(0.004)))
        } while Date() < end
        for _ in 0..<3 {
            host?.layoutSubtreeIfNeeded()
            window?.displayIfNeeded()
            RunLoop.main.run(mode: .default, before: Date().addingTimeInterval(0.003))
        }
    }

    /// Runs the plan of capture.mjs: the chunks (or a mount), then the scenario's steps.
    func run() -> NativeRun {
        CRec.reset()
        var plan: [[String: Any]] = []
        let userSteps = scn["steps"] as? [[String: Any]] ?? []
        if !userSteps.contains(where: { $0["chunk"] != nil }) {
            if let chunks = scn["chunks"] as? [String] {
                plan += chunks.map { ["chunk": $0] }
                plan.append(["end": true])
            } else {
                plan.append(["mount": true])
            }
        }
        plan += userSteps
        var out = NativeRun()
        prepareWindow()
        for (i, step) in plan.enumerated() {
            let label = "\(i + 1)"
            CRec.stepLabel = label
            var result: String?
            if let chunk = step["chunk"] as? String {
                text += chunk
                streaming = true
                CRec.isStreaming = true
                render()
            } else if step["end"] != nil {
                streaming = false
                CRec.isStreaming = false
                render()
            } else if step["mount"] != nil {
                text = scn["program"] as? String ?? ""
                streaming = false
                render()
            } else if let r = step["rerender"] as? [String: Any] {
                if let p = r["program"] as? String { text = p }
                if let s = r["isStreaming"] as? Bool { streaming = s; CRec.isStreaming = s }
                if r["newToolsIdentity"] as? Bool == true { tools = toolSpec.map { buildTools($0, scale: scale) } }
                render()
            } else if let patch = step["edit"] as? String {
                let rootId = step["rootId"] as? String ?? "root"
                text = mergeStatements(LangText(text), LangText(patch), rootId: rootId).string + "\n"
                result = text
                render()
            } else if step["unmount"] != nil {
                unmount()
            } else if let r = step["remount"] as? [String: Any] {
                unmount()
                prepareWindow()
                let initial = r["initialState"]
                if initial as? String == "$lastState" { state = lastState ?? OpenUIState([:]) }
                else if let initial { state = try! OpenUIState(json: jsonText(initial)) }
                tools = toolSpec.map { buildTools($0, scale: scale) }
                if let p = r["program"] as? String { text = p }
                streaming = false
                CRec.isStreaming = false
                render()
            } else if let ms = step["wait"] as? Double {
                settle(ms * scale)
            } else if let kind = ["press", "forcePress", "type", "focus", "blur", "set"].first(where: { step[$0] != nil }) {
                let target = step[kind] as? String ?? ""
                if let token = findTarget(target), let r = CRec.renders[token] {
                    let h = r.handles
                    switch kind {
                    case "press": result = h.press.map { $0() } ?? "no press handle on \(target)"
                    case "forcePress": result = h.forcePress.map { $0() } ?? "no forcePress handle on \(target)"
                    case "type": result = h.type.map { $0(step["text"] as? String ?? "") } ?? "no type handle on \(target)"
                    case "focus": result = h.focus.map { $0() } ?? "no focus handle on \(target)"
                    case "blur": result = h.blur.map { $0() } ?? "no blur handle on \(target)"
                    default: result = h.set.map { $0(step["value"] ?? NSNull()) } ?? "no set handle on \(target)"
                    }
                } else {
                    result = "target not found: \(target)"
                }
            }
            let minSettle = Double(ProcessInfo.processInfo.environment["OPENUI_CONTRACT_MIN_SETTLE"] ?? "") ?? 0
            let id = scn["id"] as? String ?? ""
            let ms = mountSettle[id].flatMap { step["mount"] != nil ? $0 : nil } ?? step["settle"] as? Double ?? scn["settle"] as? Double ?? 15
            settle(max(minSettle, ms * scale))
            if ProcessInfo.processInfo.environment["OPENUI_CONTRACT_DEBUG"] != nil {
                print("  native step \(label): \(jsonText(cplain(snapshotPlain(snapshot(CRec.tree)))))")
            }
            let tree = snapshot(CRec.tree)
            out.steps.append(.init(label: label, isStreaming: streaming, tree: tree, text: textOf(tree), result: result))
        }
        unmount()
        settle(5)
        out.events = CRec.events
        out.functionCalls = CFunctions.take()
        return out
    }

    /// The component a step names: `Type`, `Type#n` (1-based, document order) or `@statementId`.
    func findTarget(_ target: String) -> Int? {
        var comps: [(type: String, sid: String?, token: Int)] = []
        func walk(_ items: [CItem]) {
            for item in items {
                switch item {
                case .text: break
                case .comp(let token, let type, let sid, let inner):
                    comps.append((type, sid, token))
                    walk(inner)
                case .slot(_, _, let inner): walk(inner)
                }
            }
        }
        walk(CRec.tree)
        if target.hasPrefix("@") { return comps.first { $0.sid == String(target.dropFirst()) }?.token }
        let parts = target.split(separator: "#")
        let matches = comps.filter { $0.type == String(parts[0]) }
        let n = parts.count > 1 ? Int(parts[1])! : 1
        return n <= matches.count ? matches[n - 1].token : nil
    }

    /// capture.mjs `snapNode`: adjacent text joined, components with their props and slots.
    func snapshot(_ items: [CItem]) -> [Any] {
        var out: [Any] = []
        var text = ""
        func flush() { if !text.isEmpty { out.append(text) }; text = "" }
        for item in items {
            switch item {
            case .text(let s): text += s
            case .slot(let k, let meta, let inner):
                flush()
                out.append(["slot": k, "meta": meta, "items": snapshot(inner)] as [String: Any])
            case .comp(let token, let type, let sid, let inner):
                flush()
                var node: [String: Any] = ["type": type]
                if let sid { node["statementId"] = sid }
                node["propsOrdered"] = COrdered(pairs: CRec.renders[token]?.props ?? [])
                var rendered: [String: Any] = [:]
                var metaKeys: [String] = []
                for case let slot as [String: Any] in snapshot(inner) {
                    let v = slot["items"] as! [Any]
                    if v.isEmpty { continue }
                    let k = slot["slot"] as! String
                    rendered[k] = v.count == 1 && v[0] is String ? v[0] : v
                    if slot["meta"] as? Bool == true { metaKeys.append(k) }
                }
                node["rendered"] = rendered
                node["metaKeys"] = metaKeys
                out.append(node)
            }
        }
        flush()
        return out
    }
}

/// A snapshot with props as plain JSON (debug output).
func snapshotPlain(_ items: [Any]) -> [Any] {
    items.map { item -> Any in
        guard var node = item as? [String: Any] else { return item }
        node["props"] = cplain(node["propsOrdered"] ?? COrdered(pairs: []))
        node["propsOrdered"] = nil
        if var r = node["rendered"] as? [String: Any] {
            for (k, v) in r { if let a = v as? [Any] { r[k] = snapshotPlain(a) } }
            node["rendered"] = r
        }
        return node
    }
}

/// Visible text (meta slots left out), whitespace collapsed.
func textOf(_ items: [Any], metaKeys: Set<String> = []) -> String {
    var parts: [String] = []
    func walk(_ items: [Any]) {
        for item in items {
            if let s = item as? String { parts.append(s); continue }
            guard let node = item as? [String: Any] else { continue }
            let rendered = node["rendered"] as? [String: Any] ?? [:]
            let metas = Set(node["metaKeys"] as? [String] ?? Array(metaSlotNames))
            for k in rendered.keys.sorted(by: { slotOrder(node, $0) < slotOrder(node, $1) }) where !metas.contains(k) {
                let v = rendered[k]!
                if let s = v as? String { parts.append(s) } else if let a = v as? [Any] { walk(a) }
            }
        }
    }
    walk(items)
    return collapse(parts.joined())
}

/// Meta slots of react's test renderers (capture.mjs `meta(...)`).
let metaSlotNames: Set<String> = ["name", "value", "reactive", "form", "error", "disabled", "loading", "streaming"]

/// Slot order: the prop order of the component (natively the props list, react the props object).
func slotOrder(_ node: [String: Any], _ key: String) -> Int {
    let keys: [String]
    if let o = node["propsOrdered"] as? COrdered { keys = o.pairs.map(\.0) } else { keys = node["propKeys"] as? [String] ?? [] }
    return keys.firstIndex(of: key) ?? (key == "inspect" ? -1 : (key == "label" ? -1 : 1000))
}

func collapse(_ s: String) -> String { s.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ") }

func jsonText(_ v: Any) -> String {
    String(decoding: try! JSONSerialization.data(withJSONObject: v, options: [.fragmentsAllowed, .sortedKeys, .withoutEscapingSlashes]),
           as: UTF8.self)
}

func errorJSON(_ e: OpenUIError) -> [String: Any] {
    var d: [String: Any] = ["source": e.source.rawValue, "code": e.code.rawValue, "message": e.message]
    if let v = e.statementId { d["statementId"] = v }
    if let v = e.component { d["component"] = v }
    if let v = e.path { d["path"] = v }
    if let v = e.toolName { d["toolName"] = v }
    if let v = e.hint { d["hint"] = v }
    if let v = e.severity { d["severity"] = v.rawValue }
    return d
}
#endif

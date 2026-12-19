import SwiftUI

@MainActor public final class OpenUISnapshot {
    let session: OpenUISession
    public init(library: OpenUILibrary, source: String, state: OpenUIState? = nil,
                onAction: @escaping @MainActor (OpenUIActionEvent) -> Void = { _ in },
                onError: @escaping @MainActor ([OpenUIError]) -> Void = { _ in }) {
        session = OpenUISession(library: library, toolProvider: nil, initialState: state, onAction: onAction, onError: onError)
        session.deactivate()                                 // no query effect, no fetches, no plan tasks
        session.update(source: source, isStreaming: false)   // synchronous parse, store, tree, root, errors
    }
    public var state: OpenUIState { session.state }
    public var errors: [OpenUIError] { session.errors }
    public var hasRoot: Bool { session.root != nil }
}

/// Draw a previously prepared session, including its first frame.
public struct OpenUISnapshotView<Content: View>: View {
    let snapshot: OpenUISnapshot
    let content: (OpenUIViewScope) -> Content

    public init(_ snapshot: OpenUISnapshot, @ViewBuilder content: @escaping (OpenUIViewScope) -> Content) {
        self.snapshot = snapshot
        self.content = content
    }

    public var body: some View { SessionView(session: snapshot.session, content: content) }
}

extension OpenUISnapshotView where Content == OpenUIContent {
    public init(_ snapshot: OpenUISnapshot) { self.init(snapshot) { $0.content } }
}

// react-lang Renderer.tsx (RendererProps: response, library, isStreaming, toolProvider,
// initialState, onAction, onError, onStateUpdate, children). One view per message.
import SwiftUI
@_spi(OpenUIApp) import OpenUI

/// Renders one OpenUI message (react-lang `Renderer`); set it up with the `.openUI...` modifiers.
/// `Content` is what the view shows: `OpenUIDefaultContent` unless a `content` closure composes
/// the message with the app's own loading and failure UI (react-lang `<Renderer>{children}</Renderer>`).
public struct OpenUIView<Content: View>: View {
    /// The owned session, created on first draw (not per init: a parent redraw rebuilds this struct).
    @State private var holder = SessionHolder()
    private let source: Source
    private let content: (OpenUIViewScope) -> Content

    /// Where the message comes from.
    private enum Source {
        /// The environment path: the text so far, the rest from the environment modifiers.
        case message(source: String, isStreaming: Bool, state: Binding<OpenUIState>?)
        /// Every input given (what the modifiers fill in).
        case inputs(Inputs)
        /// A session the caller owns.
        case session(OpenUISession)
    }

    fileprivate struct Inputs {
        let source: String
        let isStreaming: Bool
        let library: OpenUILibrary
        let toolProvider: (any OpenUIToolProvider)?
        let initialState: OpenUIState?
        let onAction: @MainActor (OpenUIActionEvent) -> Void
        let onError: @MainActor ([OpenUIError]) -> Void
        let onStateUpdate: @MainActor (OpenUIState) -> Void
    }

    /// A message from its text so far (react-lang `response`; the model's reply as it streams in).
    /// Library, tools and handlers come from the modifiers: `.openUILibrary`, `.openUITool`,
    /// `.openUITools`, `.onOpenUIAction`, `.onOpenUIError`.
    /// - `isStreaming`: the model is still writing; controls are disabled and errors held back.
    /// - `state`: the message's state, kept by the app (react-lang `initialState` and
    ///   `onStateUpdate` as one binding): every user change (an edit, `@Set`, `@Reset`) writes it;
    ///   setting it from outside (a saved state) restores it. Save `state.json` to persist it.
    /// - `content`: react-lang Renderer's children. Compose `scope.content` (the message) with your
    ///   own loading and failure UI from `scope.query` (`useRendererQuery()`); `scope.defaultContent`
    ///   is what the view shows without it. The slots stack in a `VStack(alignment: .leading, spacing: 0)`.
    public init(_ source: String, isStreaming: Bool, state: Binding<OpenUIState>? = nil,
                @ViewBuilder content: @escaping (OpenUIViewScope) -> Content) {
        self.source = .message(source: source, isStreaming: isStreaming, state: state)
        self.content = content
    }

    /// Every input given here (what the modifiers fill in).
    init(source: String, isStreaming: Bool, library: OpenUILibrary, toolProvider: (any OpenUIToolProvider)?,
         initialState: OpenUIState?,
         onAction: @escaping @MainActor (OpenUIActionEvent) -> Void,
         onError: @escaping @MainActor ([OpenUIError]) -> Void,
         onStateUpdate: @escaping @MainActor (OpenUIState) -> Void,
         content: @escaping (OpenUIViewScope) -> Content) {
        self.source = .inputs(Inputs(source: source, isStreaming: isStreaming, library: library,
                                     toolProvider: toolProvider, initialState: initialState,
                                     onAction: onAction, onError: onError, onStateUpdate: onStateUpdate))
        self.content = content
    }

    /// A message whose session the caller owns (tests).
    init(session: OpenUISession, @ViewBuilder content: @escaping (OpenUIViewScope) -> Content) {
        source = .session(session)
        self.content = content
    }

    public var body: some View {
        switch source {
        case .session(let session):
            SessionView(session: session, content: content)
        case .message(let text, let isStreaming, let state):
            SetupMessageView(source: text, isStreaming: isStreaming, state: state, content: content)
        case .inputs(let inputs):
            let session = holder.session(inputs)
            // The latest provider and callbacks (react-lang's refs): not observed, nothing reruns.
            let _ = session.setInputs(provider: inputs.toolProvider, onAction: inputs.onAction, onError: inputs.onError,
                                      onStateUpdate: inputs.onStateUpdate)
            // The text and the streaming flag reach the session from here, the one path every redraw
            // takes, never through `onChange`: SwiftUI drops an onChange action that runs more than
            // once in a frame ("tried to update multiple times per frame"), and a dropped final update
            // (the last text with isStreaming false) would leave the message streaming for good.
            let _ = holder.receive(source: inputs.source, isStreaming: inputs.isStreaming)
            SessionView(session: session, content: content)
                // The first text is drawn in the first frame; polling goes on when it is shown again.
                .onAppear {
                    session.setPollingPaused(false)
                    holder.apply()
                }
                // Off screen is not unmounted: SwiftUI keeps the view and its state alive in another
                // tab, under a navigation push, or scrolled out of a lazy list, so only polling
                // pauses. Plans, fetches and mutation results go on; the session is torn down when
                // the view is really gone (the holder's deinit, react-lang `dispose` on unmount).
                .onDisappear { session.setPollingPaused(true) }
                // react-lang recreates its query manager only when the provider goes to or from null.
                .onChange(of: inputs.toolProvider == nil) {
                    session.toolProvider = inputs.toolProvider
                }
                // A state the message itself reported (the app saving onStateUpdate) is not restored.
                .onChange(of: inputs.initialState) { _, state in
                    if let state, state != session.state { session.restoreState(state) }
                }
        }
    }
}

extension OpenUIView where Content == OpenUIDefaultContent {
    /// A message from its text so far, shown as react-lang `Renderer` without children shows it
    /// (`OpenUIDefaultContent`). The parameters are the `content:` initializer's.
    public init(_ source: String, isStreaming: Bool, state: Binding<OpenUIState>? = nil) {
        self.init(source, isStreaming: isStreaming, state: state) { $0.defaultContent }
    }

    /// A message whose session the caller owns, shown with the default content (tests).
    init(session: OpenUISession) {
        self.init(session: session) { $0.defaultContent }
    }
}

/// Holds the owned session. Not observed: creating the session in `body` invalidates nothing.
/// Released with the view's state, when the view is really gone: the session is deactivated then
/// (pending plans stop, a mutation in flight completes but the steps after it do not run, fetches
/// and timers stop), even while a task still holds it.
@MainActor
private final class SessionHolder {
    private var session: OpenUISession?
    /// The newest text and streaming flag the view was drawn with, applied together.
    private var latest: (source: String, isStreaming: Bool)?
    private var applyScheduled = false

    isolated deinit { session?.deactivate() }

    /// Called from `body` with the view's inputs: keeps them and applies them on the next main-actor
    /// turn (a body must not change observed state while it runs). Updates of one turn are applied
    /// once, as the newest pair, so the end of the stream always comes with the final text.
    func receive(source: String, isStreaming: Bool) {
        if let latest, latest.isStreaming == isStreaming, latest.source == source { return }
        latest = (source, isStreaming)
        guard !applyScheduled else { return }
        applyScheduled = true
        Task { @MainActor [weak self] in self?.apply() }
    }

    /// Applies the newest inputs. Idempotent: the same text and flag again change nothing.
    func apply() {
        applyScheduled = false
        guard let session, let latest else { return }
        session.update(source: latest.source, isStreaming: latest.isStreaming)
    }

    func session<C: View>(_ inputs: OpenUIView<C>.Inputs) -> OpenUISession {
        if let session { return session }
        let made = OpenUISession(library: inputs.library, toolProvider: inputs.toolProvider, initialState: inputs.initialState,
                                 onAction: inputs.onAction, onError: inputs.onError,
                                 onStateUpdate: inputs.onStateUpdate)
        session = made
        return made
    }
}

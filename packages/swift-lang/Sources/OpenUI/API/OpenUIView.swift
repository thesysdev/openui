// react-lang Renderer.tsx (RendererProps: response, library, isStreaming, toolProvider,
// initialState, onAction, onError, onStateUpdate). One view per message.
import SwiftUI

/// Renders one OpenUI message.
///
/// ```swift
/// List(messages) { message in
///     OpenUIView(message.text, isStreaming: message.isStreaming)
///         .openUILibrary(library)
///         .openUITool(GetWeather.self) { args in WeatherResult(summary: "Sunny") }
///         .onOpenUIAction { event in send(event.humanFriendlyMessage) }
/// }
/// ```
public struct OpenUIView: View {
    /// The owned session, created on first draw (not per init: a parent redraw rebuilds this struct).
    @State private var holder = SessionHolder()
    private let external: OpenUISession?
    private let inputs: Inputs?
    /// The environment path: the text so far, the rest from the environment modifiers.
    private let message: (source: String, isStreaming: Bool, state: Binding<OpenUIState>?)?

    fileprivate struct Inputs {
        let source: String
        let isStreaming: Bool
        let library: OpenUILibrary
        let limits: OpenUILimits
        let toolProvider: (any OpenUIToolProvider)?
        let initialState: OpenUIState?
        let onAction: @MainActor (OpenUIActionEvent) -> Void
        let onError: @MainActor ([OpenUIError]) -> Void
        let onStateUpdate: @MainActor (OpenUIState) -> Void
    }

    /// A message from its text so far (react-lang `response`; the model's reply as it streams in).
    /// Library, tools and handlers come from the modifiers: `.openUILibrary`, `.openUITool`,
    /// `.openUITools`, `.onOpenUIAction`, `.onOpenUIError`; links open through `openURL`.
    /// - `isStreaming`: the model is still writing; controls are disabled and errors held back.
    /// - `state`: the message's state, kept by the app (react-lang `initialState` and
    ///   `onStateUpdate` as one binding): every user change (an edit, `@Set`, `@Reset`) writes it;
    ///   setting it from outside (a saved state) restores it. Save `state.json` to persist it.
    public init(_ source: String, isStreaming: Bool, state: Binding<OpenUIState>? = nil) {
        external = nil
        inputs = nil
        message = (source, isStreaming, state)
    }

    /// Every input given here (what the modifiers fill in).
    init(source: String, isStreaming: Bool, library: OpenUILibrary, toolProvider: (any OpenUIToolProvider)? = nil,
                initialState: OpenUIState? = nil, limits: OpenUILimits = .default,
                onAction: @escaping @MainActor (OpenUIActionEvent) -> Void = { _ in },
                onError: @escaping @MainActor ([OpenUIError]) -> Void = { _ in },
                onStateUpdate: @escaping @MainActor (OpenUIState) -> Void = { _ in }) {
        external = nil
        inputs = Inputs(source: source, isStreaming: isStreaming, library: library, limits: limits,
                        toolProvider: toolProvider, initialState: initialState,
                        onAction: onAction, onError: onError, onStateUpdate: onStateUpdate)
        message = nil
    }

    /// A message whose session the caller owns (tests).
    init(session: OpenUISession) {
        external = session
        inputs = nil
        message = nil
    }

    public var body: some View {
        if let session = external {
            SessionView(session: session)
        } else if let message {
            SetupMessageView(source: message.source, isStreaming: message.isStreaming, state: message.state)
        } else if let inputs {
            let session = holder.session(inputs)
            // The latest provider and callbacks (react-lang's refs): not observed, nothing reruns.
            let _ = session.setInputs(provider: inputs.toolProvider, onAction: inputs.onAction, onError: inputs.onError,
                                      onStateUpdate: inputs.onStateUpdate)
            // The text and the streaming flag reach the session from here, the one path every redraw
            // takes, never through `onChange`: SwiftUI drops an onChange action that runs more than
            // once in a frame ("tried to update multiple times per frame"), and a dropped final update
            // (the last text with isStreaming false) would leave the message streaming for good.
            let _ = holder.receive(source: inputs.source, isStreaming: inputs.isStreaming)
            SessionView(session: session)
                // The first text is drawn in the first frame.
                .onAppear { holder.apply() }
                // react-lang recreates its query manager only when the provider goes to or from null.
                .onChange(of: inputs.toolProvider == nil) {
                    session.toolProvider = inputs.toolProvider
                }
                .onChange(of: inputs.initialState) { _, state in
                    if let state { session.restoreState(state) }
                }
        }
    }
}

/// Holds the owned session. Not observed: creating the session in `body` invalidates nothing.
/// The session is released with the view's state, which ends its plans, fetches and timers
/// (teardown follows ownership, not appear/disappear: the same view may be drawn twice).
@MainActor
private final class SessionHolder {
    private var session: OpenUISession?
    /// The newest text and streaming flag the view was drawn with, applied together.
    private var latest: (source: String, isStreaming: Bool)?
    private var applyScheduled = false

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

    func session(_ inputs: OpenUIView.Inputs) -> OpenUISession {
        if let session { return session }
        let made = OpenUISession(library: inputs.library, toolProvider: inputs.toolProvider, initialState: inputs.initialState,
                                 limits: inputs.limits, onAction: inputs.onAction, onError: inputs.onError,
                                 onStateUpdate: inputs.onStateUpdate)
        session = made
        return made
    }
}

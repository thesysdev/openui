// The setup of a chat's OpenUI messages as SwiftUI environment modifiers (like `.refreshable` or
// `.tint`): react-lang Renderer's `library`, `toolProvider`, `onAction` and `onError` props. As
// environment values they also reach the messages inside any container they are written on.
import SwiftUI

extension View {
    /// The components the messages inside may use; required for `OpenUIView(text, isStreaming:)`
    /// (OpenUI ships no components). Build your library once (a `static let`), not in `body`. A
    /// message keeps the library it started with.
    public func openUILibrary(_ library: OpenUILibrary) -> some View {
        environment(\.openUISetupLibrary, library)
    }

    /// Tools a provider answers (a dynamic set, such as an MCP server's), asked for every name no
    /// `openUITool(T.self)` registered.
    public func openUITools(_ provider: any OpenUIToolProvider) -> some View {
        transformEnvironment(\.openUISetupTools) { tools in
            tools.provider = provider
        }
    }

    /// What the user asked for: continue the conversation (`.continueConversation`, send the
    /// message as the user's next turn) or a library action (`.custom`). Links (`@OpenUrl` and
    /// tapped markdown links) do not come here: they open through SwiftUI's `openURL` environment
    /// value, http and https only (override it with `.environment(\.openURL, OpenURLAction { ... })`).
    public func onOpenUIAction(_ handler: @escaping @MainActor (OpenUIActionEvent) -> Void) -> some View {
        environment(\.openUISetupAction, OpenUISetupHandler(run: handler))
    }

    /// The errors of the messages inside (react-lang `onError`): the current list, published when
    /// it changes and after the stream ends (an empty list clears them). Send them back to the
    /// model to repair its program, or log them.
    public func onOpenUIError(_ handler: @escaping @MainActor ([OpenUIError]) -> Void) -> some View {
        environment(\.openUISetupErrors, OpenUISetupHandler(run: handler))
    }
}

/// A tool's arguments do not fit `T` (a required one missing, or of another type). The text never
/// holds the arguments: the program reads a failed mutation's error (`m.error`).
struct OpenUIToolArgumentsError: LocalizedError, CustomStringConvertible {
    let tool: String
    let type: String
    var description: String { "the arguments of \(tool) do not decode as \(type): the arguments do not fit" }
    var errorDescription: String? { description }
}

// MARK: Environment

/// The tools set with `openUITool` / `openUITools`.
struct OpenUISetupTools: Sendable {
    var named: [String: @MainActor @Sendable (OpenUIValue) async throws -> OpenUIValue] = [:]
    var provider: (any OpenUIToolProvider)?

    var isEmpty: Bool { named.isEmpty && provider == nil }

    /// The provider a session asks (nil when nothing is registered: queries keep their defaults).
    var toolProvider: (any OpenUIToolProvider)? { isEmpty ? nil : SetupToolProvider(named: named, provider: provider) }
}

private struct SetupToolProvider: MainActorToolProvider {
    let named: [String: @MainActor @Sendable (OpenUIValue) async throws -> OpenUIValue]
    let provider: (any OpenUIToolProvider)?

    func call(_ name: String, arguments: OpenUIValue) async throws -> OpenUIValue {
        try await callOnMainActor(name, arguments: arguments)
    }

    @MainActor func callOnMainActor(_ name: String, arguments: OpenUIValue) async throws -> OpenUIValue {
        if let tool = named[name] { return try await tool(arguments) }
        if let provider { return try await provider.call(name, arguments: arguments) }
        throw OpenUIToolNotFound(name: name, available: named.keys.sorted())
    }
}

/// A handler in the environment (a struct, so `@Entry` has a Sendable default).
struct OpenUISetupHandler<Value>: Sendable {
    let run: @MainActor (Value) -> Void

    init(run: @escaping @MainActor (Value) -> Void) {
        self.run = run
    }
}

extension EnvironmentValues {
    @Entry var openUISetupLibrary: OpenUILibrary? = nil
    @Entry var openUISetupTools = OpenUISetupTools()
    @Entry var openUISetupAction: OpenUISetupHandler<OpenUIActionEvent>? = nil
    @Entry var openUISetupErrors: OpenUISetupHandler<[OpenUIError]>? = nil
}

// MARK: The message view of the environment path

/// `OpenUIView(text, isStreaming:)`: the full-initializer view with its inputs from the environment, links
/// through `openURL`.
struct SetupMessageView<Content: View>: View {
    let source: String
    let isStreaming: Bool
    /// The app's binding of the message state (`OpenUIView(text, isStreaming:, state:)`).
    var state: Binding<OpenUIState>? = nil
    /// The app's slots (`OpenUIView(text, isStreaming:) { scope in ... }`).
    let content: (OpenUIViewScope) -> Content
    @Environment(\.openUISetupLibrary) private var library
    @Environment(\.openUISetupTools) private var tools
    @Environment(\.openUISetupAction) private var onAction
    @Environment(\.openUISetupTypedActions) private var typedActions
    @Environment(\.openUISetupErrors) private var onError: OpenUISetupHandler<[OpenUIError]>?
    @Environment(\.openURL) private var openURL
    @State private var tracker = StateTracker()

    var body: some View {
        let onAction = self.onAction, openURL = self.openURL, onError = self.onError, typed = self.typedActions
        let state = self.state, tracker = self.tracker
        if let library {
        OpenUIView(source: source, isStreaming: isStreaming, library: library, toolProvider: tools.toolProvider,
                   initialState: state.map { tracker.initial(for: $0.wrappedValue) },
                   onAction: { event in
                       if case .openURL = event {
                           // http and https only (allowedURL is nil for every other scheme).
                           if let url = event.allowedURL { openURL(url) }
                           return
                       }
                       // A typed handler consumes its action (`.onOpenUIAction(CopyToClipboard.self)`).
                       if case .custom(let name, let params, _) = event, let handle = typed.named[name], handle(params) { return }
                       onAction?.run(event)
                   },
                   onError: { errors in onError?.run(errors) },
                   onStateUpdate: { next in
                       tracker.lastEmitted = next
                       state?.wrappedValue = next
                   },
                   content: content)
        } else {
            // A setup mistake, shown where the message would be (OpenUI has no default components).
            Text("OpenUIView: no library. Add .openUILibrary(library) above this view.")
                .font(.footnote).foregroundStyle(.red)
        }
    }
}

/// Tells a state the app set (restore it) from the state the message itself reported (keep going).
@MainActor
private final class StateTracker {
    var lastEmitted: OpenUIState?
    private var current: OpenUIState?

    /// The `initialState` to give the message for the binding's value: it changes only when the app
    /// set a state the message did not report.
    func initial(for value: OpenUIState) -> OpenUIState {
        if current == nil || (value != lastEmitted && value != current) { current = value }
        return current ?? value
    }
}

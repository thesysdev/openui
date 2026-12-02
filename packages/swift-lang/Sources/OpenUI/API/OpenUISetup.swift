// The setup of a chat's OpenUI messages as SwiftUI environment modifiers (like `.refreshable` or
// `.tint`): write them on each `OpenUIView(text, isStreaming:)`; as environment values they also
// reach the messages inside any container they are written on. Each modifier fills one input of the full initializer (`library`, `toolProvider`,
// `onAction`, `onError`); that initializer keeps working and ignores these.
import SwiftUI

extension View {
    /// The components the messages inside may use; required for `OpenUIView(text, isStreaming:)`
    /// (OpenUI ships no components). Build your library once (a `static let`), not in `body`. A
    /// message keeps the library it started with.
    public func openUILibrary(_ library: OpenUILibrary) -> some View {
        environment(\.openUISetupLibrary, library)
    }

    /// A tool the model's `Query("name", args)` and `Mutation("name", args)` call: `Args` is decoded
    /// from the call's arguments (JSON), the result is encoded back.
    ///
    /// ```swift
    /// .openUITool("get_weather") { (args: WeatherArgs) in
    ///     try await weather.forecast(for: args.city)      // any Encodable
    /// }
    /// ```
    /// Calls run on the main actor; a thrown error fails the call (`tool-error`). Repeat the
    /// modifier for more tools. A name nothing answers is reported as `tool-not-found` with the
    /// registered names.
    public func openUITool<Args: Decodable, Result: Encodable>(
        _ name: String, _ run: @escaping @MainActor @Sendable (Args) async throws -> Result
    ) -> some View {
        transformEnvironment(\.openUISetupTools) { tools in
            tools.named[name] = { @MainActor arguments in
                let args: Args
                do { args = try arguments.decode(Args.self) } catch {
                    throw OpenUIToolArgumentsError(tool: name, type: "\(Args.self)", underlying: error)
                }
                let result = try await run(args)
                return try OpenUIValue(encoding: result)
            }
        }
    }

    /// An untyped tool (quick prototypes): the call's arguments in, any value out.
    public func openUITool(_ name: String, _ run: @escaping @MainActor @Sendable (OpenUIValue) async throws -> OpenUIValue) -> some View {
        transformEnvironment(\.openUISetupTools) { tools in
            tools.named[name] = run
        }
    }

    /// Tools a provider answers (a dynamic set, such as an MCP server's), asked for every name no
    /// `openUITool` registered.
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

/// A tool's arguments could not be decoded into its `Args` type.
public struct OpenUIToolArgumentsError: LocalizedError, CustomStringConvertible {
    public let tool: String
    public let type: String
    public let underlying: any Error
    public var description: String { "the arguments of \(tool) do not decode as \(type): \(underlying)" }
    public var errorDescription: String? { description }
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

private struct SetupToolProvider: OpenUIToolProvider, OpenUIToolNameListing {
    let named: [String: @MainActor @Sendable (OpenUIValue) async throws -> OpenUIValue]
    let provider: (any OpenUIToolProvider)?

    /// The registered names; nil when a provider may answer others.
    var toolNames: Set<String>? { provider == nil ? Set(named.keys) : nil }

    func call(_ name: String, arguments: OpenUIValue) async throws -> OpenUIValue {
        if let tool = named[name] { return try await tool(arguments) }
        if let provider {
            do { return try await provider.call(name, arguments: arguments) } catch let missing as OpenUIToolNotFound {
                throw OpenUIToolNotFound(name: name, available: Array(Set(named.keys).union(missing.available)).sorted())
            }
        }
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
    /// `.openUITheme` was set: the theme's accent wins over `.tint`.
    @Entry var openUIThemeIsSet = false
}

// MARK: The message view of the environment path

/// `OpenUIView(text, isStreaming:)`: the full-initializer view with its inputs from the environment, links
/// through `openURL`, and the accent from `.tint` unless an `OpenUITheme` was set.
struct SetupMessageView: View {
    let source: String
    let isStreaming: Bool
    /// The app's binding of the message state (`OpenUIView(text, isStreaming:, state:)`).
    var state: Binding<OpenUIState>? = nil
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
                   })
            .modifier(TintAccent())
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

/// The theme's accent follows the platform tint (`.tint(_:)`, else the app's accent colour), unless
/// the app set a full `OpenUITheme`. SwiftUI does not expose the tint as a colour, so the built-in
/// components draw the accent with `colors.accentStyle` (the `.tint` shape style).
private struct TintAccent: ViewModifier {
    @Environment(\.openUITheme) private var theme
    @Environment(\.openUIThemeIsSet) private var themeIsSet

    func body(content: Content) -> some View {
        content.environment(\.openUITheme, tinted)
    }

    private var tinted: OpenUITheme {
        var theme = self.theme
        guard !themeIsSet else { return theme }
        theme.light.accentIsTint = true
        theme.dark.accentIsTint = true
        return theme
    }
}

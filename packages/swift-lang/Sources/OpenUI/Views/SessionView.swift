// react-lang Renderer's output: the app's slots (`<Renderer>{children}</Renderer>`, `Renderer.Content`,
// `Renderer.DefaultContent`, `useRendererQuery()`), the environment every component reads, and the
// link handler that turns a tapped http or https link into an open-URL event (the library never
// opens one); any other link (`tel:`, `mailto:`) goes to the app's `openURL` around the view.
import SwiftUI

@_spi(OpenUIApp) public struct SessionView<Content: View>: View {
    let session: OpenUISession
    let content: (OpenUIViewScope) -> Content
    @Environment(\.openURL) private var outerOpenURL

    public init(session: OpenUISession, content: @escaping (OpenUIViewScope) -> Content) {
        self.session = session
        self.content = content
    }

    public var body: some View {
        // The query is read here, so the slots are drawn again when it changes.
        let scope = OpenUIViewScope(query: session.query, session: session)
        slots(scope)
            .environment(session)
            .environment(\.openUIIsStreaming, session.isStreaming)
            .environment(\.openUIQueryLoading, session.query.isLoading)
            .environment(\.openUIQuery, session.query)
            .environment(\.openURL, OpenURLAction { [outerOpenURL] url in
                if isWebURL(url) {
                    session.openLink(url)
                } else {
                    outerOpenURL(url)
                }
                return .handled
            })
    }

    @ViewBuilder private func slots(_ scope: OpenUIViewScope) -> some View {
        if Content.self == OpenUIDefaultContent.self {
            // The default draws as it always has: no stack around it.
            content(scope)
        } else {
            // Always a view, even when the slots draw nothing (as the default's ZStack).
            ZStack(alignment: .topLeading) {
                Color.clear.frame(width: 0, height: 0)
                VStack(alignment: .leading, spacing: 0) { content(scope) }
            }
        }
    }
}

/// react-lang Renderer's slots, for `OpenUIView`'s `content` closure: the message's query state and
/// its content, to compose with your own loading and failure UI.
@MainActor
public struct OpenUIViewScope {
    /// Query loading, failures and retry (react-lang `useRendererQuery()`); the same value as
    /// `@Environment(\.openUIQuery)`.
    public let query: OpenUIQueryState
    let session: OpenUISession

    /// The message (react-lang `Renderer.Content`): dimmed while a query loads, kept (its state
    /// too) but hidden while one has failed. Nothing before a root statement renders.
    public var content: OpenUIContent { OpenUIContent(session: session) }

    /// What the view shows without `content` (react-lang `Renderer.DefaultContent`): the message
    /// dimmed under a spinner while a query loads; a failed query shows its defaults.
    public var defaultContent: OpenUIDefaultContent { OpenUIDefaultContent(session: session) }
}

/// The message, kept while queries load or fail (react-lang `Renderer.Content`).
public struct OpenUIContent: View {
    let session: OpenUISession

    public var body: some View {
        if let root = session.root {
            if !session.isActive {
                NodeHost(node: root, session: session).id(root.id)
            } else {
                live(root)
            }
        }
    }

    private func live(_ root: Node) -> some View {
        let query = session.query
        let failed = !query.errors.isEmpty
        return NodeHost(node: root, session: session).id(root.id)
            .opacity(query.isLoading ? 0.6 : 1)
            .accessibilityAddTraits(query.isLoading ? .updatesFrequently : [])
            // react-lang `hidden` while a query has failed: still mounted, takes no space, not drawn.
            .frame(width: failed ? 0 : nil, height: failed ? 0 : nil, alignment: .topLeading)
            .clipped()
            .opacity(failed ? 0 : 1)
            .allowsHitTesting(!failed)
            .accessibilityHidden(failed)
    }
}

/// The message dimmed under a spinner while a query loads (react-lang `Renderer.DefaultContent`).
public struct OpenUIDefaultContent: View {
    let session: OpenUISession

    public var body: some View {
        let loading = session.query.isLoading
        // Always a view (an empty one has no lifecycle, so its onChange would never fire).
        ZStack(alignment: .topLeading) {
            if let root = session.root {
                NodeHost(node: root, session: session).id(root.id)
            } else {
                Color.clear.frame(width: 0, height: 0)
            }
        }
        .opacity(loading ? 0.6 : 1)
        .overlay {
            if loading { ProgressView().accessibilityLabel("Loading") }
        }
        .accessibilityAddTraits(loading ? .updatesFrequently : [])
    }
}

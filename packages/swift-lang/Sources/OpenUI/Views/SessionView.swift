// react-lang Renderer's output: the root's view, the query-loading state (react-lang's default
// content: a spinner over dimmed content, `aria-busy`), and the link handler that turns a tapped
// markdown link into an open-URL event (http and https only; the library never opens a URL).
import SwiftUI

struct SessionView: View {
    let session: OpenUISession

    var body: some View {
        let loading = session.query.isLoading
        // Always a view (an empty one has no lifecycle, so its onChange would never fire).
        ZStack(alignment: .topLeading) {
            if let root = session.root {
                NodeHost(node: root).id(root.id)
            } else {
                Color.clear.frame(width: 0, height: 0)
            }
        }
        .opacity(loading ? 0.6 : 1)
        .overlay {
            if loading { ProgressView().accessibilityLabel("Loading") }
        }
        .accessibilityAddTraits(loading ? .updatesFrequently : [])
        .environment(session)
        .environment(\.openUIIsStreaming, session.isStreaming)
        .environment(\.openUIQueryLoading, session.query.isLoading)
        .environment(\.openUIQuery, session.query)
        .environment(\.openURL, OpenURLAction { url in
            if isWebURL(url) { session.openLink(url) }
            return .handled
        })
    }
}

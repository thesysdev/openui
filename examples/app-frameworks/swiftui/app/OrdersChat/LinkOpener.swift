import SwiftUI
#if os(iOS)
import SafariServices
#else
import AppKit
#endif

/// Opens the links an answer asks for (an order's tracking page): in an in-app Safari sheet on
/// iPhone, in the default browser on the Mac. `content` gets the open function to hand to the chat.
struct LinkOpener<Content: View>: View {
    @ViewBuilder var content: (_ open: @escaping (URL) -> Void) -> Content

    #if os(iOS)
    @State private var shown: ShownLink?

    var body: some View {
        content { shown = ShownLink(url: $0) }
            .sheet(item: $shown) { link in
                SafariView(url: link.url).ignoresSafeArea()
            }
    }
    #else
    var body: some View {
        content { NSWorkspace.shared.open($0) }
    }
    #endif
}

#if os(iOS)
/// The link in the Safari sheet.
private struct ShownLink: Identifiable {
    let url: URL
    var id: URL { url }
}

/// Safari's own view controller, so the reader stays in the app and comes back with Done.
private struct SafariView: UIViewControllerRepresentable {
    var url: URL

    func makeUIViewController(context: Context) -> SFSafariViewController {
        SFSafariViewController(url: url)
    }

    func updateUIViewController(_ controller: SFSafariViewController, context: Context) {}
}
#endif

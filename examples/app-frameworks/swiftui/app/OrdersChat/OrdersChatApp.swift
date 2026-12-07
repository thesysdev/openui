import OpenUIIntelligentUI
import SwiftUI

@main
struct OrdersChatApp: App {
    @State private var model = ChatModel(backend: SSEChatBackend())

    var body: some Scene {
        WindowGroup {
            SceneRoot(model: model)
        }
        #if os(macOS)
        .defaultSize(width: 520, height: 760)
        #endif
    }
}

/// The window's content: the chat, with the reader's light/dark pick kept with the window and links
/// opened by the platform's link opener.
private struct SceneRoot: View {
    var model: ChatModel
    @SceneStorage("appearance") private var picked = ""

    var body: some View {
        LinkOpener { open in
            ChatWindow(model: model, picked: Binding(
                get: { .stored(picked) },
                set: { picked = $0?.stored ?? "" }
            ), openURL: open)
        }
    }
}

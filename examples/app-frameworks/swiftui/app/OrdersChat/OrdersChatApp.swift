import SwiftUI

@main
struct OrdersChatApp: App {
    @State private var model = ChatModel(backend: SSEChatBackend())

    var body: some Scene {
        WindowGroup {
            LinkOpener { open in ChatView(model: model, openURL: open) }
        }
        #if os(macOS)
        .defaultSize(width: 520, height: 760)
        #endif
    }
}

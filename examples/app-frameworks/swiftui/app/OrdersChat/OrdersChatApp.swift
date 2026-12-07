import SwiftUI

@main
struct OrdersChatApp: App {
    @State private var model = ChatModel(backend: SSEChatBackend())

    var body: some Scene {
        WindowGroup {
            ChatView(model: model)
        }
        #if os(macOS)
        .defaultSize(width: 520, height: 760)
        #endif
    }
}

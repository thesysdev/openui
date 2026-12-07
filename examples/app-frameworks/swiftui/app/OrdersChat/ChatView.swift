import OpenUI
import os
import SwiftUI

/// The two prompts an empty chat offers, as in the Jetpack Compose example.
let suggestions = [
    "Show my recent orders with a chart of their totals",
    "I want to return something",
]

let log = Logger(subsystem: "dev.openui.examples.OrdersChat", category: "chat")

/// The chat: the title, the messages, and the input. `openURL` opens a link an answer asks for
/// (the app's `LinkOpener` gives it); without one, SwiftUI's `openURL` opens it.
struct ChatView: View {
    var model: ChatModel
    var openURL: ((URL) -> Void)?

    init(model: ChatModel, openURL: ((URL) -> Void)? = nil) {
        self.model = model
        self.openURL = openURL
    }

    @Environment(\.openURL) private var systemOpenURL
    @State private var draft = ""

    var body: some View {
        NavigationStack {
            messageList
                .safeAreaInset(edge: .bottom, spacing: 0) { composer }
                .navigationTitle("Orders")
                #if os(iOS)
                .navigationBarTitleDisplayMode(.inline)
                #endif
        }
    }

    private var messageList: some View {
        @Bindable var model = model
        return ScrollViewReader { list in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 16) {
                    if model.messages.isEmpty {
                        ForEach(suggestions, id: \.self) { suggestion in
                            Button(suggestion) { model.send(suggestion) }
                                .buttonStyle(.bordered)
                        }
                    }
                    // Keyed by id, so each message keeps its own view and state.
                    ForEach($model.messages) { $message in
                        switch message.role {
                        case .user:
                            UserBubble(text: message.label ?? message.text)
                        case .assistant:
                            AssistantMessage(message: $message, send: { model.send($0, label: $1) }, openURL: open)
                        }
                    }
                    Color.clear.frame(height: 1).id(Self.bottom)
                }
                .padding(16)
                // Follow the reply as it streams in: the list grows a frame after the text does (the
                // renderer parses once per frame), so follow its height rather than its text.
                .onGeometryChange(for: CGFloat.self, of: \.size.height) { _ in
                    guard !model.messages.isEmpty else { return }
                    list.scrollTo(Self.bottom, anchor: .bottom)
                }
            }
        }
    }

    private var composer: some View {
        HStack(alignment: .bottom, spacing: 8) {
            TextField("Ask about your orders", text: $draft, axis: .vertical)
                .lineLimit(1...4)
                .textFieldStyle(.roundedBorder)
                .onSubmit(send)
            Button("Send", action: send)
                .buttonStyle(.borderedProminent)
                .disabled(!canSend)
        }
        .padding(12)
        .background(.bar)
    }

    /// Send is off while a reply streams, so a second turn can't start by accident.
    private var canSend: Bool {
        !model.isBusy && !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private func send() {
        guard canSend else { return }
        model.send(draft)
        draft = ""
    }

    private func open(_ url: URL) {
        if let openURL { openURL(url) } else { systemOpenURL(url) }
    }

    private static let bottom = "bottom"
}

private struct UserBubble: View {
    var text: String

    var body: some View {
        HStack {
            Spacer(minLength: 48)
            Text(text)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(Color.accentColor.opacity(0.15), in: .rect(cornerRadius: 16))
        }
    }
}

/// One assistant reply, drawn by Intelligent UI as it streams; a spinner until its first text.
private struct AssistantMessage: View {
    @Binding var message: ChatMessage
    var send: (_ text: String, _ label: String?) -> Void
    var openURL: (URL) -> Void

    var body: some View {
        // Each OpenUIView sits in a stack: a bare one as a list row never returns on iOS.
        VStack(alignment: .leading, spacing: 8) {
            if message.text.isEmpty && message.isStreaming {
                ProgressView()
                    .accessibilityIdentifier("loading")
            } else if !message.text.isEmpty {
                OpenUIView(message.text, isStreaming: message.isStreaming, state: $message.state)
                    .openUILibrary(AppLibrary.library)
                    // The model's Query("get_orders", ...) calls: answered from the app's data.
                    .openUITool(GetOrders.self) { args in try await OrdersAPI.orders(args.status) }
                    .onOpenUIAction { event in
                        switch event {
                        case .continueConversation(let text, let context, let actionContext):
                            var turn = text
                            if let context {
                                turn += "\nContext: \(context.jsonString)"
                            }
                            if let formState = actionContext.formState, !formState.keys.isEmpty {
                                turn += "\nForm state: \(formState.json)"
                            }
                            let label = event.humanFriendlyMessage
                            send(turn, label.isEmpty ? text : label)
                        // The renderer opens no link itself: the app does.
                        case .openURL(let url, _):
                            openURL(url)
                        case .custom(let name, let params, _):
                            log.info("custom action \(name) \(params.jsonString)")
                        }
                    }
                    .onOpenUIError { errors in
                        for error in errors {
                            log.warning("\(error.code.rawValue) \(error.message)")
                        }
                    }
            }
            if let reason = message.error {
                Text("Couldn't get a reply: \(reason)")
                    .foregroundStyle(.red)
                    .accessibilityIdentifier("reply-error")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

import OpenUI
import OpenUIIntelligentUI
import os
import SwiftUI

/// The two prompts an empty chat offers, as in the Jetpack Compose example.
let suggestions = [
    "Show my recent orders with a chart of their totals",
    "I want to return something",
]

let log = Logger(subsystem: "dev.openui.examples.OrdersChat", category: "chat")

/// The chat: the title, the messages, and the input.
struct ChatView: View {
    var model: ChatModel
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.appearanceMode) private var appearanceMode
    @State private var draft = ""
    /// Whether the list follows the newest reply; off once the reader drags the list themself.
    @State private var following = true
    /// True while a reply streams and for a moment after, while its last frames and query results land.
    @State private var settling = false

    var body: some View {
        NavigationStack {
            messageList
                .background(theme.canvas.color.ignoresSafeArea())
                .safeAreaInset(edge: .bottom, spacing: 0) { composer }
                .navigationTitle("Orders")
                #if os(iOS)
                .navigationBarTitleDisplayMode(.inline)
                #endif
                .toolbar {
                    if let appearanceMode {
                        ToolbarItem(placement: .primaryAction) { AppearanceSwitch(mode: appearanceMode) }
                    }
                }
        }
        .foregroundStyle(theme.ink.color)
        // Intelligent UI's ink, not the system accent, tints the toolbar and the controls.
        .tint(theme.ink.color)
    }

    private var messageList: some View {
        @Bindable var model = model
        return ScrollViewReader { list in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 16) {
                    if model.messages.isEmpty {
                        ForEach(suggestions, id: \.self) { suggestion in
                            Button(suggestion) { model.send(suggestion) }
                                .buttonStyle(SuggestionButtonStyle())
                        }
                    }
                    // Keyed by id, so each message keeps its own view and state.
                    ForEach($model.messages) { $message in
                        switch message.role {
                        case .user:
                            UserBubble(text: message.label ?? message.text)
                        case .assistant:
                            AssistantMessage(message: $message, send: { model.send($0, label: $1) })
                        }
                    }
                    Color.clear.frame(height: 1).id(Self.bottom)
                }
                .padding(16)
                // Follow the reply as it streams in: the list grows a frame after the text does (the
                // renderer parses once per frame), so follow its height rather than its text. Only
                // while a reply is landing: a lazy stack's height also changes as rows above are laid
                // out, and following that would pull a reader who scrolls up back to the bottom.
                .onGeometryChange(for: CGFloat.self, of: \.size.height) { _ in
                    guard following, settling else { return }
                    list.scrollTo(Self.bottom, anchor: .bottom)
                }
            }
            // A drag is the reader taking over; the next turn follows again.
            .simultaneousGesture(DragGesture(minimumDistance: 10).onChanged { _ in following = false })
            .onChange(of: model.messages.count) { following = true }
            .onChange(of: model.isBusy, initial: true) { _, busy in
                if busy {
                    settling = true
                } else {
                    // The reply's last frame and its query results land just after the stream ends.
                    Task {
                        try? await Task.sleep(for: .seconds(1))
                        if !model.isBusy { settling = false }
                    }
                }
            }
        }
    }

    private var composer: some View {
        HStack(alignment: .bottom, spacing: 8) {
            ComposerField(text: $draft, onSubmit: send)
            Button("Send", action: send)
                .buttonStyle(SendButtonStyle())
                .disabled(!canSend)
        }
        .padding(12)
        .background(theme.canvas.color.ignoresSafeArea())
        .overlay(alignment: .top) {
            Rectangle().fill(theme.border.color).frame(height: 1)
        }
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

    private static let bottom = "bottom"
}

/// The chat's input in Intelligent UI's field look (react-components' large Input), drawn from the
/// library's public tokens: a faint ink fill and border, a darker border and a soft ring on focus.
/// There is no system focus ring and no solid outline.
private struct ComposerField: View {
    @Binding var text: String
    var onSubmit: () -> Void
    @Environment(\.intelligentTheme) private var theme
    @FocusState private var focused: Bool

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: theme.radiusMd, style: .circular)
        let ink = theme.ink.color
        TextField(
            "Ask about your orders", text: $text,
            prompt: Text("Ask about your orders").foregroundStyle(ink.opacity(0.6)),
            axis: .vertical
        )
        .textFieldStyle(.plain)
        .lineLimit(1...4)
        .font(.system(size: 16))
        .foregroundStyle(ink)
        .tint(ink)
        .focused($focused)
        .focusEffectDisabled()
        .onSubmit(onSubmit)
        .padding(.horizontal, 12)
        .padding(.vertical, 7)
        .frame(maxWidth: .infinity, minHeight: 40, alignment: .leading)
        .background(ink.opacity(0.02), in: shape)
        .overlay { shape.strokeBorder(ink.opacity(focused ? 0.30 : 0.12), lineWidth: 1).allowsHitTesting(false) }
        .background {
            if focused { shape.inset(by: -1.25).stroke(ink.opacity(0.06), lineWidth: 2.5).allowsHitTesting(false) }
        }
        .contentShape(shape)
    }
}

/// Send: an ink capsule with on-ink text, faded while it is off.
private struct SendButtonStyle: ButtonStyle {
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 15, weight: .medium))
            .foregroundStyle(theme.onInk.color)
            .padding(.horizontal, 16)
            .frame(minHeight: 40)
            .background(configuration.isPressed ? theme.inkHover.color : theme.ink.color, in: .capsule)
            .opacity(isEnabled ? 1 : 0.35)
            .contentShape(.capsule)
    }
}

/// A suggestion: ink text in Intelligent UI's bordered, rounded box.
private struct SuggestionButtonStyle: ButtonStyle {
    @Environment(\.intelligentTheme) private var theme

    func makeBody(configuration: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: theme.radiusMd, style: .circular)
        configuration.label
            .font(.system(size: 15))
            .foregroundStyle(theme.ink.color)
            .multilineTextAlignment(.leading)
            .padding(.horizontal, 12)
            .padding(.vertical, 9)
            .background(configuration.isPressed ? theme.pressed.color : theme.surface.color, in: shape)
            .overlay { shape.strokeBorder(theme.border.color, lineWidth: 1) }
            .contentShape(shape)
    }
}

private struct UserBubble: View {
    var text: String
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        HStack {
            Spacer(minLength: 48)
            Text(text)
                .foregroundStyle(theme.ink.color)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(theme.surfaceStrong.color, in: .rect(cornerRadius: theme.radiusLg))
        }
    }
}

/// One assistant reply, drawn by Intelligent UI as it streams; a spinner until its first text.
private struct AssistantMessage: View {
    @Binding var message: ChatMessage
    var send: (_ text: String, _ label: String?) -> Void
    @Environment(\.openURL) private var openURL
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        // Each OpenUIView sits in a stack: a bare one as a list row never returns on iOS.
        VStack(alignment: .leading, spacing: 8) {
            if message.text.isEmpty && message.isStreaming {
                ProgressView()
            } else if !message.text.isEmpty {
                OpenUIView(message.text, isStreaming: message.isStreaming, state: $message.state)
                    .openUILibrary(AppLibrary.library)
                    // The model's Query("get_orders", ...) calls: answered from the app's data.
                    .openUITools(appTools)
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
                        // OpenUI opens no link itself: SwiftUI's openURL hands it to the system
                        // (Safari on iPhone, the default browser on the Mac).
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
                    .foregroundStyle(theme.danger.color)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

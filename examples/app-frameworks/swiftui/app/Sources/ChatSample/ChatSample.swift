import Foundation
import Observation
import OpenUI
import OpenUIIntelligentUI
import SwiftUI

/// One chat message. An assistant message's text is OpenUI Lang; `state` holds what the user did
/// in its UI (form values, `$variables`).
struct ChatMessage: Identifiable {
    enum Role: String, Codable { case user, assistant }

    let id: UUID
    let role: Role
    var text: String
    var isStreaming = false
    var state = OpenUIState([:])
}

/// The conversation: sends it to the backend, streams the reply into a new message, and saves
/// every message with its state so the UI comes back as the user left it.
@MainActor @Observable
final class ChatModel {
    var messages: [ChatMessage] = []
    var problem: String?
    private let backend: URL
    private let file = URL.applicationSupportDirectory.appending(path: "ChatSample/messages.json")

    init(backend: URL) {
        self.backend = backend
        load()
    }

    func send(_ text: String) {
        guard !text.isEmpty, messages.last?.isStreaming != true else { return }
        messages.append(ChatMessage(id: UUID(), role: .user, text: text))
        let reply = ChatMessage(id: UUID(), role: .assistant, text: "", isStreaming: true)
        messages.append(reply)
        Task { await stream(into: reply.id) }
    }

    /// A button in a reply asked to continue the chat: its message, and the submitted form's values.
    func send(_ event: OpenUIActionEvent) {
        guard let formName = event.formName, let form = event.formState?[formName] else { return send(event.humanFriendlyMessage) }
        send(event.humanFriendlyMessage + "\n\nForm \(formName): \(form.jsonString)")
    }

    /// Server-Sent Events, one JSON object per `data:` line: `{"delta": "..."}`, `{"done": true}` or
    /// `{"error": "..."}`.
    private func stream(into id: UUID) async {
        struct Frame: Decodable { let delta: String?; let done: Bool?; let error: String? }
        defer { update(id) { $0.isStreaming = false }; save() }
        do {
            var request = URLRequest(url: backend)
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            let turns = messages.filter { $0.id != id }.map { ["role": $0.role.rawValue, "content": $0.text] }
            request.httpBody = try JSONEncoder().encode(["messages": turns])
            let (bytes, response) = try await URLSession.shared.bytes(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            guard (200..<300).contains(status) else { throw URLError(.badServerResponse, userInfo: ["status": status]) }
            for try await line in bytes.lines where line.hasPrefix("data:") {
                let frame = try JSONDecoder().decode(Frame.self, from: Data(line.dropFirst(5).utf8))
                if let delta = frame.delta { update(id) { $0.text += delta } }
                if let error = frame.error { problem = error }
                if frame.done == true || frame.error != nil { break }
            }
        } catch {
            problem = error.localizedDescription
        }
    }

    private func update(_ id: UUID, _ change: (inout ChatMessage) -> Void) {
        if let i = messages.firstIndex(where: { $0.id == id }) { change(&messages[i]) }
    }

    // MARK: Persistence

    private struct Saved: Codable { let id: UUID; let role: ChatMessage.Role; let text: String; let state: String }

    func save() {
        let saved = messages.map { Saved(id: $0.id, role: $0.role, text: $0.text, state: $0.state.json) }
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? JSONEncoder().encode(saved).write(to: file, options: .atomic)
    }

    private func load() {
        guard let data = try? Data(contentsOf: file), let saved = try? JSONDecoder().decode([Saved].self, from: data) else { return }
        messages = saved.map { ChatMessage(id: $0.id, role: $0.role, text: $0.text, state: (try? OpenUIState(json: $0.state)) ?? OpenUIState([:])) }
    }
}

struct ChatView: View {
    @Bindable var model: ChatModel
    @State private var draft = ""
    @FocusState private var typing: Bool
    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack {
            ScrollViewReader { proxy in
                List($model.messages) { $message in
                    if message.role == .user {
                        Text(message.text).bold()
                    } else {
                        // One view per row. A List on iOS counts a row's views from its type, and
                        // OpenUIView's type refers to itself, so a bare OpenUIView row never returns.
                        VStack(alignment: .leading, spacing: 0) {
                            OpenUIView(message.text, isStreaming: message.isStreaming, state: $message.state)
                                .openUILibrary(IntelligentUI.library)           // the components the model may use
                                .onOpenUIAction { event in
                                    switch event {
                                    case .continueConversation: model.send(event)  // a button's next turn
                                    case .openURL(let url, _): openURL(url)        // a tapped link
                                    case .custom: break
                                    }
                                }
                                .onChange(of: message.state) { model.save() }   // every user change
                        }
                    }
                }
                .defaultScrollAnchor(.bottom)                                // opens at the newest message
                .onChange(of: model.messages.last?.text) {                   // a new message, or streamed text
                    if let last = model.messages.last { proxy.scrollTo(last.id, anchor: .bottom) }
                }
            }
            if let problem = model.problem { Text(problem).foregroundStyle(.red) }
            HStack {
                TextField("Message", text: $draft).focused($typing).onSubmit(submit)
                Button("Send", action: submit)
            }
            .padding()
        }
    }

    private func submit() {
        model.send(draft)
        draft = ""
        typing = false                                                       // dismisses the keyboard
    }
}

@main
struct ChatSampleApp: App {
    @State private var model = ChatModel(backend: URL(string: "http://127.0.0.1:8787/chat")!)

    var body: some Scene {
        WindowGroup { ChatView(model: model) }
    }
}

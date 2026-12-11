import Foundation
import Observation
import OpenUI

struct ChatMessage: Identifiable {
    enum Role: String { case user, assistant }

    let id: Int
    var role: Role
    /// What is sent to the backend: the user's turn, or the assistant's OpenUI Lang so far.
    var text: String
    /// What a user bubble shows when it differs from `text`.
    var label: String?
    var isStreaming = false
    /// Why the reply failed, shown in the chat.
    var error: String?
    /// The assistant message's renderer state (what the reader filled in or changed).
    var state = OpenUIState([:])
}

/// The conversation, in memory: nothing is saved to disk.
@Observable
final class ChatModel {
    /// The messages, oldest first. The view binds each assistant message's `state`.
    var messages: [ChatMessage] = []

    /// True while a reply streams: one turn at a time.
    var isBusy: Bool { messages.last?.isStreaming == true }

    @ObservationIgnored private let backend: any ChatBackend
    @ObservationIgnored private var nextID = 0

    init(backend: any ChatBackend) {
        self.backend = backend
    }

    /// Sends a user turn and streams the reply into a new assistant message. Refused while a reply
    /// streams.
    func send(_ text: String, label: String? = nil) {
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, !isBusy else { return }
        messages.append(ChatMessage(id: makeID(), role: .user, text: text, label: label))
        let history = messages.filter { $0.error == nil }.map { ChatTurn(role: $0.role.rawValue, content: $0.text) }
        let id = makeID()
        messages.append(ChatMessage(id: id, role: .assistant, text: "", isStreaming: true))
        let stream = backend.reply(to: history)
        Task {
            do {
                for try await delta in stream { edit(id) { $0.text += delta } }
            } catch {
                edit(id) { $0.error = error.localizedDescription }
            }
            edit(id) { $0.isStreaming = false }
        }
    }

    private func makeID() -> Int {
        defer { nextID += 1 }
        return nextID
    }

    private func edit(_ id: Int, _ change: (inout ChatMessage) -> Void) {
        guard let index = messages.firstIndex(where: { $0.id == id }) else { return }
        change(&messages[index])
    }
}

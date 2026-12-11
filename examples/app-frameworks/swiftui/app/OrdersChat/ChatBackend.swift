import Foundation

/// The backend's chat route: the example's Next.js backend on this Mac, which the iOS Simulator
/// reaches as `localhost` too. Set the `BACKEND_URL` environment variable (in the scheme's Run
/// arguments, or `SIMCTL_CHILD_BACKEND_URL` with `xcrun simctl launch`) to use another port or
/// your Mac's LAN address from a device, e.g. `http://192.168.1.20:3000/api/chat`.
let backendURL: URL = ProcessInfo.processInfo.environment["BACKEND_URL"].flatMap(URL.init(string:))
    ?? URL(string: "http://localhost:3000/api/chat")!

/// One turn of the conversation as the backend reads it: assistant turns are their OpenUI Lang.
struct ChatTurn: Equatable, Sendable {
    var role: String
    var content: String
}

/// Why a reply failed, as the chat shows it.
struct ChatBackendError: LocalizedError, Equatable {
    var message: String
    var errorDescription: String? { message }
}

/// Where replies come from: the history in, the reply's text out as the model writes it.
protocol ChatBackend {
    /// The reply to `history`, as pieces of text. Fails with an error the chat shows; cancelling
    /// the iteration stops the reply.
    func reply(to history: [ChatTurn]) -> AsyncThrowingStream<String, Error>
}

/// The example's Next.js backend: POSTs `{"messages": [{role, content}, ...]}` and reads its SSE
/// frames, `data: {"delta": "..."}` then `data: {"done": true}`, or `data: {"error": "..."}`.
struct SSEChatBackend: ChatBackend {
    var url: URL = backendURL
    var session: URLSession = .shared

    func reply(to history: [ChatTurn]) -> AsyncThrowingStream<String, Error> {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        request.httpBody = try? JSONSerialization.data(withJSONObject: [
            "messages": history.map { ["role": $0.role, "content": $0.content] },
        ])
        let session = session
        return AsyncThrowingStream { continuation in
            let task = Task {
                do {
                    let (bytes, response) = try await session.bytes(for: request)
                    if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
                        // The route answers a failure before streaming as JSON: {"error": "..."}.
                        var body = Data()
                        for try await byte in bytes { body.append(byte) }
                        let reason = (Self.object(body)?["error"] as? String) ?? "HTTP \(http.statusCode)"
                        throw ChatBackendError(message: reason)
                    }
                    for try await line in bytes.lines where line.hasPrefix("data:") {
                        guard let frame = Self.object(Data(line.dropFirst(5).utf8)) else { continue }
                        if let error = frame["error"] { throw ChatBackendError(message: "\(error)") }
                        if frame["done"] as? Bool == true { break }
                        if let delta = frame["delta"] as? String { continuation.yield(delta) }
                    }
                    continuation.finish()
                } catch {
                    continuation.finish(throwing: error)
                }
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    private static func object(_ data: Data) -> [String: Any]? {
        (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }
}

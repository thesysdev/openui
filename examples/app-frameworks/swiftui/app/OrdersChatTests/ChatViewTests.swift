#if os(macOS)
import XCTest
@testable import OrdersChat

/// The real chat view and model on the Mac, with a scripted backend in place of the network.
/// XCTestCase is nonisolated, so the class is too and each test runs on the main actor.
nonisolated final class ChatViewTests: XCTestCase {
    @MainActor private func show(_ backend: ChatBackend) -> HostedChat {
        let chat = HostedChat(backend)
        addTeardownBlock { @MainActor in chat.close() }
        return chat
    }

    @MainActor func testAScriptedReplyDrawsItsComponents() {
        let reply = #"root = Card([Title("Your orders", "md"), Text("Three orders are on their way.", "sm"), Button("Track them")])"#
        let backend = ScriptedBackend(pieces: reply.chunked(16))
        let chat = show(backend)

        chat.ask("Where are my orders?")

        chat.settle { chat.texts.contains("Track them") }
        let texts = chat.texts
        XCTAssertTrue(texts.contains("Where are my orders?"), "\(texts)")
        XCTAssertTrue(texts.contains("Your orders"), "\(texts)")
        XCTAssertTrue(texts.contains("Three orders are on their way."), "\(texts)")
        XCTAssertTrue(texts.contains("Track them"), "\(texts)")
        XCTAssertEqual(backend.requests, [[ChatTurn(role: "user", content: "Where are my orders?")]])
    }

    @MainActor func testAnEmptyChatOffersTheSuggestionsAndOneSendsItsText() {
        let backend = ScriptedBackend(pieces: [#"root = Text("Here they are.")"#])
        let chat = show(backend)
        XCTAssertNotNil(chat.button(suggestions[0]))
        XCTAssertNotNil(chat.button(suggestions[1]))

        chat.press(suggestions[0])

        chat.settle { chat.texts.contains("Here they are.") }
        XCTAssertTrue(chat.texts.contains("Here they are."), "\(chat.texts)")
        XCTAssertEqual(backend.requests, [[ChatTurn(role: "user", content: suggestions[0])]])
        XCTAssertNil(chat.button(suggestions[1]))
    }

    @MainActor func testASpinnerShowsUntilTheFirstTextAndSendIsOffWhileTheReplyStreams() {
        let (deltas, reply) = AsyncThrowingStream<String, Error>.makeStream()
        let chat = show(ScriptedBackend { _ in deltas })

        chat.ask("Where are my orders?")

        chat.settle { chat.shows(identifier: "loading") }
        XCTAssertTrue(chat.shows(identifier: "loading"))
        chat.type("And another question")
        XCTAssertEqual(chat.button("Send")?.isEnabled, false)

        reply.yield(#"root = Text("On its way.")"#)
        chat.settle { !chat.shows(identifier: "loading") }
        XCTAssertFalse(chat.shows(identifier: "loading"))
        XCTAssertEqual(chat.button("Send")?.isEnabled, false)

        reply.finish()
        chat.settle { chat.button("Send")?.isEnabled == true }
        XCTAssertTrue(chat.texts.contains("On its way."), "\(chat.texts)")
        XCTAssertEqual(chat.button("Send")?.isEnabled, true)
    }

    @MainActor func testABackendErrorIsShownInTheChat() {
        let chat = show(ScriptedBackend { _ in
            AsyncThrowingStream { $0.finish(throwing: ChatBackendError(message: "THESYS_API_KEY is not configured")) }
        })

        chat.ask("Where are my orders?")

        let shown = "Couldn't get a reply: THESYS_API_KEY is not configured"
        chat.settle { chat.texts.contains(shown) }
        XCTAssertTrue(chat.texts.contains(shown), "\(chat.texts)")
        XCTAssertFalse(chat.shows(identifier: "loading"))
        XCTAssertEqual(chat.button("Send")?.isEnabled, false) // the draft was sent and cleared
    }
}
#endif

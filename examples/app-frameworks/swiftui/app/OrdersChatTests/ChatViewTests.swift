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

    private static func returnForm(reason: String = "") -> String {
        #"""
        root = Card([Title("Request a return", "md"), returnForm])
        returnForm = Form([Input($orderId, "Order ID", "text", null, {required: true}), Select($reason, ["Damaged", "Wrong item", "No longer needed"], "Reason", "Choose a reason", {required: true}), Button("Submit return", @ToAssistant("Request a return"))])
        $orderId = ""
        $reason = "\#(reason)"
        """#
    }

    @MainActor func testAnEmptyReturnFormShowsRequiredErrorsAndSendsNothing() {
        let backend = ScriptedBackend(pieces: [Self.returnForm()])
        let chat = show(backend)

        chat.ask("I want to return something")
        chat.settle { chat.button("Submit return")?.isEnabled == true && !chat.model.isBusy }
        chat.press("Submit return")

        let error = "This field is required"
        chat.settle { chat.texts.filter { $0 == error }.count == 2 }
        XCTAssertEqual(chat.texts.filter { $0 == error }.count, 2, "\(chat.texts)")
        XCTAssertEqual(backend.requests, [[ChatTurn(role: "user", content: "I want to return something")]])
    }

    @MainActor func testAFilledReturnFormSendsItsValuesAndShowsTheShortLabel() throws {
        // The Select options live in a separate popover window from the hosted chat.
        let form = Self.returnForm(reason: "Damaged")
        let backend = ScriptedBackend { history in
            AsyncThrowingStream { continuation in
                continuation.yield(history.count == 1 ? form : #"root = Text("Return requested.")"#)
                continuation.finish()
            }
        }
        let chat = show(backend)

        chat.ask("I want to return something")
        chat.settle { chat.button("Submit return")?.isEnabled == true && !chat.model.isBusy }
        let label = "Request a return"
        let titleCount = chat.texts.filter { $0 == label }.count
        chat.type("ORD-123", fieldLabel: "Order ID")
        chat.press("Submit return")

        chat.settle { chat.texts.contains("Return requested.") }
        XCTAssertEqual(backend.requests.count, 2)
        let turn = try XCTUnwrap(backend.requests.last?.last)
        XCTAssertEqual(turn.role, "user")
        let lines = turn.content.components(separatedBy: "\nForm state: ")
        XCTAssertEqual(lines.first, label)
        XCTAssertEqual(lines.count, 2)
        let json = try XCTUnwrap(lines.dropFirst().first)
        let values = try JSONDecoder().decode([String: String].self, from: Data(json.utf8))
        XCTAssertEqual(values["$orderId"], "ORD-123")
        XCTAssertEqual(values["$reason"], "Damaged")
        XCTAssertEqual(chat.texts.filter { $0 == label }.count, titleCount + 1, "\(chat.texts)")
        XCTAssertFalse(chat.texts.contains { $0.contains("Form state:") }, "\(chat.texts)")
    }
}
#endif

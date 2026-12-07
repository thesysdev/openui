package com.openui.example.orders

import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import java.io.IOException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.consumeAsFlow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The real chat screen and ViewModel on the JVM, with a scripted backend in place of the network. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ChatScreenTest {
    @get:Rule val compose = createComposeRule()

    /** Replays [script] for each turn and records the history each turn sent. */
    private class ScriptedBackend(private val script: (List<ChatTurn>) -> Flow<String>) : ChatBackend {
        val requests = mutableListOf<List<ChatTurn>>()
        override fun reply(history: List<ChatTurn>): Flow<String> = script(history).also { requests += history }
    }

    private fun show(backend: ChatBackend, opened: MutableList<String> = mutableListOf()) {
        val viewModel = ChatViewModel(backend)
        compose.setContent { MaterialTheme { ChatScreen(viewModel, onOpenUrl = { opened += it }) } }
    }

    private fun ask(question: String) {
        compose.onNodeWithTag("input").performTextInput(question)
        compose.onNodeWithText("Send").performClick()
    }

    @Test
    fun aScriptedReplyDrawsItsComponents() {
        val reply = """root = Card([Title("Your orders", "md"), Text("Three orders are on their way.", "sm"), Button("Track them")])"""
        val backend = ScriptedBackend { flowOf(*reply.chunked(16).toTypedArray()) }
        show(backend)

        ask("Where are my orders?")

        compose.onNodeWithText("Where are my orders?").assertExists()
        compose.onNodeWithText("Your orders").assertExists()
        compose.onNodeWithText("Three orders are on their way.").assertExists()
        compose.onNodeWithText("Track them").assertExists()
        assertEquals(listOf(ChatTurn("user", "Where are my orders?")), backend.requests.single())
    }

    @Test
    fun anEmptyChatOffersTheSuggestions() {
        val backend = ScriptedBackend { flowOf("""root = Text("Here they are.")""") }
        show(backend)

        compose.onNodeWithText(Suggestions[0]).performClick()

        assertEquals(listOf(ChatTurn("user", Suggestions[0])), backend.requests.single())
        compose.onNodeWithText(Suggestions[1]).assertDoesNotExist()
    }

    @Test
    fun aSpinnerShowsUntilTheFirstTextAndSendIsOffWhileTheReplyStreams() {
        val deltas = Channel<String>(Channel.UNLIMITED)
        show(ScriptedBackend { deltas.consumeAsFlow() })

        ask("Where are my orders?")

        compose.onNodeWithTag("loading").assertExists()
        compose.onNodeWithTag("input").performTextInput("And another question")
        compose.onNodeWithText("Send").assertIsNotEnabled()

        deltas.trySend("""root = Text("On its way.")""")
        compose.waitForIdle()
        compose.onNodeWithTag("loading").assertDoesNotExist()
        compose.onNodeWithText("Send").assertIsNotEnabled()

        deltas.close()
        compose.waitForIdle()
        compose.onNodeWithText("On its way.").assertExists()
        compose.onNodeWithText("Send").assertIsEnabled()
    }

    @Test
    fun aRecreatedScreenKeepsTheConversationAndEachAnswersState() {
        val reply = "root = Col([Input(\$name, \"Name\"), Text(\"Hello \" + \$name)])\n\$name = \"\""
        val viewModel = ChatViewModel(ScriptedBackend { flowOf(reply) })
        val restoration = StateRestorationTester(compose)
        restoration.setContent { MaterialTheme { ChatScreen(viewModel, onOpenUrl = {}) } }
        ask("What's your name?")
        compose.onNode(hasSetTextAction() and !hasTestTag("input")).performTextInput("Ada")
        compose.onNodeWithText("Hello Ada").assertExists()

        restoration.emulateSavedInstanceStateRestore()   // as on rotation: the views go, the ViewModel stays

        compose.onNodeWithText("What's your name?").assertExists()
        compose.onNodeWithText("Hello Ada").assertExists()
    }

    private fun showReturnForm(): ScriptedBackend {
        val reply = """
            root = Card([Title("Return an item", "md"), returnForm])
            returnForm = Form([Input(${'$'}orderId, "Order ID", "text", null, {required: true}), Select(${'$'}reason, ["Damaged", "Wrong item", "No longer needed"], "Reason", "Choose a reason", {required: true}), Button("Submit return", @ToAssistant("Request a return", {source: "return"}))])
            ${'$'}orderId = ""
            ${'$'}reason = ""
        """.trimIndent()
        val backend = ScriptedBackend { history ->
            flowOf(if (history.size == 1) reply else """root = Text("Return received.")""")
        }
        show(backend)
        ask("I want to return something")
        return backend
    }

    @Test
    fun anEmptyReturnFormDoesNotSendAnotherTurn() {
        val backend = showReturnForm()

        compose.onNodeWithText("Submit return").performClick()

        compose.onAllNodesWithText("This field is required").assertCountEquals(2)
        compose.onNodeWithText("Request a return").assertDoesNotExist()
        assertEquals(1, backend.requests.size)
    }

    @Test
    fun aFilledReturnFormSendsItsValuesAndShowsTheShortLabel() {
        val backend = showReturnForm()
        compose.onNode(hasSetTextAction() and !hasTestTag("input")).performTextInput("ORD-123")
        compose.onNodeWithText("Choose a reason").performClick()
        compose.onNodeWithText("Damaged").performClick()

        compose.onNodeWithText("Submit return").performClick()

        compose.onNodeWithText("Return received.").assertExists()
        compose.onNodeWithText("Request a return").assertExists()
        assertEquals(2, backend.requests.size)
        val turn = backend.requests.last().last()
        assertEquals("user", turn.role)
        val lines = turn.content.lines()
        assertEquals("Request a return", lines[0])
        assertEquals("Context: {\"source\":\"return\"}", lines[1])
        assertTrue(lines[2].startsWith("Form state: "))
        assertTrue(lines[2].contains("ORD-123"))
        assertTrue(lines[2].contains("Damaged"))
    }

    @Test
    fun aBackendErrorIsShownInTheChat() {
        show(ScriptedBackend { flow { throw IOException("THESYS_API_KEY is not configured") } })

        ask("Where are my orders?")

        compose.onNodeWithText("Couldn't get a reply: THESYS_API_KEY is not configured").assertExists()
        compose.onNodeWithText("Send").assertIsNotEnabled()   // the draft was sent and cleared
        compose.onNodeWithTag("loading").assertDoesNotExist()
    }

    @Test
    fun aReplyThatQueriesOrdersDrawsOneOrderRowPerOrderFromTheRealHandler() {
        show(ScriptedBackend { flowOf(*OrdersReply.chunked(24).toTypedArray()) })

        ask("Show my recent orders")

        compose.waitUntil(5_000) { compose.onAllNodesWithTag("OrderRow").fetchSemanticsNodes().size == OrdersApi.all.size }
        for (order in OrdersApi.all) {
            compose.onNodeWithText(order.item).assertExists()
            compose.onNodeWithText(order.id).assertExists()
        }
    }

    @Test
    fun aStatusFilterDrawsOnlyThoseOrders() {
        show(ScriptedBackend { flowOf(OrdersReply.replace("{}", "{status: \"shipped\"}")) })

        ask("Which orders have shipped?")

        compose.waitUntil(5_000) { compose.onAllNodesWithTag("OrderRow").fetchSemanticsNodes().isNotEmpty() }
        compose.onAllNodesWithTag("OrderRow").assertCountEquals(2)
        compose.onNodeWithText("Trail running shoes").assertExists()
        compose.onNodeWithText("Espresso grinder").assertExists()
        compose.onNodeWithText("Desk lamp").assertDoesNotExist()
    }

    @Test
    fun tappingAnOrderRowHandsItsTrackingUrlToTheLinkHandler() {
        val opened = mutableListOf<String>()
        show(ScriptedBackend { flowOf(OrdersReply) }, opened)
        ask("Show my recent orders")
        compose.waitUntil(5_000) { compose.onAllNodesWithTag("OrderRow").fetchSemanticsNodes().size == OrdersApi.all.size }

        compose.onNodeWithText("Espresso grinder").performScrollTo().performClick()

        compose.waitForIdle()
        assertEquals(listOf("https://www.example.com/track/ORD-1042"), opened)
    }

    private companion object {
        /** A reply as the backend's prompt example writes it: the rows come from the get_orders query. */
        const val OrdersReply = """root = Card([Title("Your orders", "md"), rows])
orders = Query("get_orders", {}, [])
rows = Col(@Each(orders, "o", OrderRow(o.item, o.id, o.status, o.total, @OpenUrl(o.trackingUrl))))"""
    }
}

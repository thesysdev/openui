package dev.openui.compose

import dev.openui.compose.runtime.Actions
import kotlin.test.Test
import kotlin.test.assertEquals

/** `@OpenUrl` reaches the app only for http and https links (the iOS renderer's isWebURL); others are skipped. */
class OpenUrlAllowListTest {
    @Test
    fun onlyHttpAndHttpsAreWebUrls() {
        val allowed = listOf("https://example.com", "http://localhost:3000/x", "HTTPS://EXAMPLE.COM/A", "HtTp://x.y/?q=1#f")
        val blocked = listOf(
            "javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:msgbox(1)",
            " javascript:alert(1)", " https://example.com", "\u0000javascript:alert(1)", "\tjavascript:alert(1)",
            "java\tscript:alert(1)", "java\nscript:alert(1)", "%6Aavascript:alert(1)", "javascript%3Aalert(1)",
            "mailto:a@b.com", "tel:+15551234", "ftp://ftp.example.com/f", "//evil.com/path", "/relative/path", "relative",
            "?q=1", "#frag", "", "https://example.com/a b",
        )
        for (u in allowed) assertEquals(true, Actions.isWebUrl(u), u)
        for (u in blocked) assertEquals(false, Actions.isWebUrl(u), u)
    }

    @Test
    fun aBlockedLinkIsSkippedAndThePlanGoesOn() {
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(basicLibrary(), coroutineContext = kotlinx.coroutines.Dispatchers.Unconfined, onAction = { events.add(it) })
        s.update("root = Stack([b])\nb = Button(\"Go\", Action([@OpenUrl(\"javascript:alert(1)\"), @OpenUrl(\"https://x.test\"), @ToAssistant(\"after\")]))", false)
        val node = (s.rootInfo!!.slots[0].second[0] as OpenUIEntry.Child).info
        val action = node.props.first { it.first == "action" }.second as OpenUIActionPlanValue
        s.actions.press(node.node, "Go", action, false, false)
        assertEquals(listOf("open_url", "continue_conversation"), events.map { it.type })
        assertEquals("https://x.test", (events[0] as OpenUIActionEvent.OpenUrl).url)
    }
}

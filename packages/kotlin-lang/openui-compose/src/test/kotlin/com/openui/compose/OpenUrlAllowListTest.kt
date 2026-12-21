package com.openui.compose

import com.openui.compose.runtime.isWebUrl
import com.openui.compose.runtime.webUrl
import kotlin.test.Test
import kotlin.test.assertEquals
import com.openui.lang.OpenUIActionPlanValue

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
            "?q=1", "#frag", "",
        )
        for (u in allowed) assertEquals(true, isWebUrl(u), u)
        for (u in blocked) assertEquals(false, isWebUrl(u), u)
    }

    /** What Foundation `URL(string:)` gives on macOS 26 for each (absoluteString; null: no URL), as the iOS renderer sends it. */
    @Test
    fun charactersAUrlCannotHoldArePercentEncodedAsFoundationDoes() {
        val cases = listOf(
            "https://example.com/a b" to "https://example.com/a%20b",
            "https://example.com/a\"b" to "https://example.com/a%22b",
            "https://example.com/<a>" to "https://example.com/%3Ca%3E",
            "https://example.com/a\\b" to "https://example.com/a%5Cb",
            "https://example.com/a^b" to "https://example.com/a%5Eb",
            "https://example.com/a`b" to "https://example.com/a%60b",
            "https://example.com/{a}" to "https://example.com/%7Ba%7D",
            "https://example.com/a|b" to "https://example.com/a%7Cb",
            "https://example.com/[a]" to "https://example.com/%5Ba%5D",
            "https://example.com/\u00e9" to "https://example.com/%C3%A9",
            "https://example.com/\uD83D\uDE00" to "https://example.com/%F0%9F%98%80",
            "https://example.com/a\u00a0b" to "https://example.com/a%C2%A0b",
            "https://example.com/a\tb" to "https://example.com/a%09b",
            "https://example.com/a\nb" to "https://example.com/a%0Ab",
            "https://example.com/a\u0000b" to "https://example.com/a%00b",
            "https://example.com/a\u007fb" to "https://example.com/a%7Fb",
            "https://example.com/%zz" to "https://example.com/%25zz",
            "https://example.com/a%" to "https://example.com/a%25",
            "https://example.com/a%2" to "https://example.com/a%252",
            "https://example.com/%20" to "https://example.com/%20",
            "https://example.com/a%2Fb" to "https://example.com/a%2Fb",
            "https://example.com/a%7e" to "https://example.com/a%7e",
            "https://example.com/a#b#c" to "https://example.com/a#b%23c",
            "https://example.com/a b?q=c d#e f" to "https://example.com/a%20b?q=c%20d#e%20f",
            "https://example.com/a?b=[1]&c=|" to "https://example.com/a?b=%5B1%5D&c=%7C",
            "https://example.com/#[x]{y}" to "https://example.com/#%5Bx%5D%7By%7D",
            "https://example.com/a?b?c" to "https://example.com/a?b?c",
            "https://example.com/a?b#c?d" to "https://example.com/a?b#c?d",
            "https://example.com/~!$&'()*+,;=:@-._" to "https://example.com/~!$&'()*+,;=:@-._",
            "https://example.com/a " to "https://example.com/a%20",
            "https://example.com?a b" to "https://example.com?a%20b",
            "https:/a b" to "https:/a%20b",
            "https:a b" to "https:a%20b",
            "https://user:p w@example.com/" to "https://user:p%20w@example.com/",
            "https://u se@example.com/" to "https://u%20se@example.com/",
            "http://[::1]/a b" to "http://[::1]/a%20b",
            "HTTPS://example.com/a b" to "HTTPS://example.com/a%20b",
            "https://ex%41mple.com/" to "https://ex%41mple.com/",
            "https://ex_ample.com/" to "https://ex_ample.com/",
            "https://example.com:/a" to "https://example.com:/a",
            "https://" to "https://",
            "https://\u4f8b\u3048.jp/a" to "https://xn--r8jz45g.jp/a",
            "https://ex ample.com/a" to null,
            "https://example.com /" to null,
            "https:// example.com/" to null,
            "https:// /" to null,
            "http://a b" to null,
            "https://exa\"mple.com/" to null,
            "https://exa%mple.com/" to null,
            "https://example.com:80 80/" to null,
            "https://[::1 ]/" to null,
            " https://example.com/" to null,
            "javascript:alert(1) x" to null,
        )
        for ((written, sent) in cases) assertEquals(sent, webUrl(written), written)
    }

    @Test
    fun aLinkWithASpaceIsSentEncoded() {
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(basicLibrary(), coroutineContext = kotlinx.coroutines.Dispatchers.Unconfined, onAction = { events.add(it) })
        s.update("root = Stack([b])\nb = Button(\"Go\", Action([@OpenUrl(\"https://example.com/a b\")]))", false)
        val node = (s.rootInfo!!.slots[0].second[0] as OpenUISlotItem.Child).info
        s.actions.press(node.node, "Go", node.props.first { it.first == "action" }.second as OpenUIActionPlanValue, false, false)
        assertEquals("https://example.com/a%20b", (events.single() as OpenUIActionEvent.OpenUrl).url)
    }

    @Test
    fun aBlockedLinkIsSkippedAndThePlanGoesOn() {
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(basicLibrary(), coroutineContext = kotlinx.coroutines.Dispatchers.Unconfined, onAction = { events.add(it) })
        s.update("root = Stack([b])\nb = Button(\"Go\", Action([@OpenUrl(\"javascript:alert(1)\"), @OpenUrl(\"https://x.test\"), @ToAssistant(\"after\")]))", false)
        val node = (s.rootInfo!!.slots[0].second[0] as OpenUISlotItem.Child).info
        val action = node.props.first { it.first == "action" }.second as OpenUIActionPlanValue
        s.actions.press(node.node, "Go", action, false, false)
        assertEquals(listOf("open_url", "continue_conversation"), events.map { it.type })
        assertEquals("https://x.test", (events[0] as OpenUIActionEvent.OpenUrl).url)
    }
}

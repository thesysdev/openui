package dev.openui.compose

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.unit.Density
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * onError against react-lang (onerror-parity/reference.mjs runs react-lang's Renderer in jsdom at test
 * time, from this repository's packages/react-lang, for the same library and programs; skipped when Node
 * or the built package is missing): per scenario every call, in order, with the phase it came in (streaming, settled, an equal rerender, a press, a regenerated message streaming) and each
 * error's code, source, message, hint, statement, component, path and tool.
 */
@OptIn(OpenUIInternalApi::class)
class OnErrorParityTest {
    private val stack = testComponent("Stack", "Stack", listOf(OpenUIProp.children("children", required = true))) { ctx -> Column { ctx.Children("children") } }
    private val text = testComponent("Text", "Text", listOf(OpenUIProp.string("text", required = true))) { ctx -> BasicText(ctx.text("text") ?: "null") }
    private val num = testComponent("Num", "Num", listOf(OpenUIProp.number("value", required = true))) { ctx -> BasicText(ctx.text("value") ?: "null") }
    private val button = testComponent("Button", "Button", listOf(OpenUIProp.string("label", required = true), OpenUIProp.action("action"))) { ctx -> BasicText(ctx.text("label") ?: "") }
    private val boom = OpenUIFunctionDefinition("Boom", "Throws.", listOf(OpenUIProp.number("x", required = true)), OpenUIPropType.Text,
        OpenUIFunctionImpl { throw IllegalStateException("boom") })
    private val lib = OpenUILibrary(listOf(stack, text, num, button), "Stack", functions = listOf(boom))
    private val tools = openUITools {
        tool("ok") { mapOf("n" to 1) }
        tool("fail") { throw IllegalStateException("nope") }
    }

    private val react: OpenUIObject get() = reactLang

    private companion object {
        val reactLang: OpenUIObject by lazy { OpenUIValue.fromJson(NodeReference.run("/onerror-parity/reference.mjs", "openui.reactLang")) as OpenUIObject }
    }

    private fun json(e: OpenUIError): String = OpenUIObject.of(*listOfNotNull(
        "source" to OpenUIValue.of(e.source.wire), "code" to OpenUIValue.of(e.code.wire), "message" to OpenUIValue.of(e.message),
        e.statementId?.let { "statementId" to OpenUIValue.of(it) }, e.component?.let { "component" to OpenUIValue.of(it) },
        e.path?.let { "path" to OpenUIValue.of(it) }, e.toolName?.let { "toolName" to OpenUIValue.of(it) },
        e.hint?.let { "hint" to OpenUIValue.of(it) }, e.severity?.let { "severity" to OpenUIValue.of(it.wire) },
    ).toTypedArray()).toJson()

    /**
     * react's error as the same JSON (keys in the same order; react's `undefined` fields are absent). The one
     * intended difference: a `tool-error` message ends at `"<tool>" failed`, without react's `: <exception text>`
     * (security review #15: that text may hold the tool's arguments or results).
     */
    private fun json(e: OpenUIObject): String = OpenUIObject.of(*listOf("source", "code", "message", "statementId", "component", "path", "toolName", "hint", "severity")
        .mapNotNull { k -> e[k]?.takeUnless { it.isNull }?.let { v ->
            val m = v.stringOrNull()
            k to if (k == "message" && e["code"]?.stringOrNull() == "tool-error" && m != null && "\" failed: " in m) OpenUIValue.of(m.substringBefore("\" failed: ") + "\" failed") else v
        } }.toTypedArray()).toJson()

    private fun calls(name: String): List<String> {
        val calls = ArrayList<String>()
        var phase = ""
        val s = OpenUISession(lib, tools, onError = { list -> calls.add(phase + " " + list.joinToString(",", "[", "]") { json(it) }) }, coroutineContext = Dispatchers.Unconfined)
        val program = (react[name] as OpenUIObject)["program"]!!.stringOrNull()!!
        val scene = ImageComposeScene(400, 400, Density(1f)) { OpenUIView(s) }
        var t = 0L
        fun frame() { t += 16_000_000; scene.render(t) }
        try {
            phase = "streaming-half"; s.update(program.substring(0, program.length / 2), true); frame()
            phase = "streaming-full"; s.update(program, true); frame()
            phase = "settled"; s.update(program, false); frame(); frame()
            phase = "rerender"; s.update(program, false); frame()
            if ((react[name] as OpenUIObject)["press"]?.boolOrNull() == true) {
                phase = "press"
                val b = (s.rootInfo!!.slots[0].second[0] as OpenUIEntry.Child).info
                s.actions.press(b.node, "Go", b.props.first { it.first == "action" }.second as OpenUIActionPlanValue, false, true)
                frame()
            }
            phase = "restream"; s.update(program.substring(0, program.length / 2), true); frame()
        } finally { scene.close(); s.deactivate() }
        return calls
    }

    private fun expected(name: String): List<String> = ((react[name] as OpenUIObject)["calls"] as OpenUIArray).items.map { c ->
        c as OpenUIObject
        c["phase"]!!.stringOrNull() + " " + (c["errors"] as OpenUIArray).items.joinToString(",", "[", "]") { json(it as OpenUIObject) }
    }

    @Test
    fun onErrorIsReactLangsForEveryScenario() {
        if (!skiaAvailable) return
        val diffs = react.keys.mapNotNull { name -> calls(name).takeIf { it != expected(name) }?.let { "$name\n  react:  ${expected(name)}\n  kotlin: $it" } }
        assertEquals("", diffs.joinToString("\n"))
    }

    @Test
    fun aRegeneratedMessageDoesNotFetchTheOldQueriesAgain() {
        val called = ArrayList<String>()
        val s = OpenUISession(lib, OpenUIToolProvider { name, _ -> called.add(name); throw IllegalStateException("nope") }, coroutineContext = Dispatchers.Unconfined)
        s.update("q = Query(\"fail\", {}, {n: 0})\nroot = Stack([Text(\"x\")])\n", false)
        assertEquals(listOf("fail"), called)
        s.update("root = Stack([", true)
        assertEquals(listOf("fail"), called, "the old message's query is not fetched again")
        s.deactivate()
    }
}

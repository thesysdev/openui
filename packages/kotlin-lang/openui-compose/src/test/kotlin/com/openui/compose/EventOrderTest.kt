package com.openui.compose

import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject

/**
 * The order of the callbacks and tool calls a change makes, as react-lang makes them: onAction and
 * onStateUpdate where they happen, then the fetches the render asks for (an instant answer lands), then
 * onError (an effect after that render); what an answer changes is evaluated after that.
 */
class EventOrderTest {
    private val lib = basicLibrary()

    private fun session(log: MutableList<String>, answer: (String, OpenUIValue) -> OpenUIValue) = OpenUISession(
        lib,
        OpenUIToolProvider { name, args -> log.add("call $name ${args.toJson()}"); answer(name, args).also { log.add("result $name") } },
        coroutineContext = Dispatchers.Unconfined,
        onError = { log.add("onError ${it.map { e -> e.code.name }}") },
        onStateUpdate = { log.add("state") },
    )

    @Test
    fun aQueryStartsBeforeTheMountOnError() {
        val log = ArrayList<String>()
        val s = session(log) { _, _ -> OpenUIObject.of("t" to OpenUIValue.of("x")) }
        s.update("root = Stack([TextContent(w.t)])\nw = Query(\"weather\", {}, {t: \"\"})", false)
        assertEquals(listOf("call weather {}", "result weather", "onError []"), log)
    }

    @Test
    fun aQueryWaitingOnAnotherStartsAfterTheOnErrorOfTheRenderBefore() {
        val log = ArrayList<String>()
        val s = session(log) { name, _ ->
            if (name == "user") OpenUIObject.of("id" to OpenUIValue.of("u7")) else OpenUIObject.of("n" to OpenUIValue.of(3.0))
        }
        s.update("""
            root = Stack([TextContent("" + o.n)])
            u = Query("user", {}, {id: ""})
            o = Query("orders", {uid: u.id}, {n: 0})
        """.trimIndent(), false)
        assertEquals(listOf("call user {}", "result user", "onError []", "call orders {\"uid\":\"u7\"}", "result orders"), log)
    }

    @Test
    fun aWriteReportsItsStateBeforeTheRefetch() {
        val log = ArrayList<String>()
        val s = session(log) { _, args -> OpenUIObject.of("t" to (args as OpenUIObject)["city"]!!) }
        s.update("\$city = \"Paris\"\nroot = Stack([TextContent(w.t)])\nw = Query(\"weather\", {city: \$city}, {t: \"\"})", false)
        log.clear()
        s.writeState("\$city", OpenUIValue.of("Rome"))
        assertEquals(listOf("state", "call weather {\"city\":\"Rome\"}", "result weather"), log)
    }
}

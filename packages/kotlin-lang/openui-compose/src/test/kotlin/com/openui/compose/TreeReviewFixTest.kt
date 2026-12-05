package com.openui.compose

import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIError

/** Node identity, restored state and the node cap (review items A1, A6, A7; Swift ReviewFixTests). */
class TreeReviewFixTest {
    private fun kids(s: OpenUISession): List<OpenUINodeInfo> =
        s.rootInfo!!.slots.first { it.first == "children" }.second.filterIsInstance<OpenUISlotItem.Child>().map { it.info }

    /** A1: children are keyed by position path (react-lang keys), so an @Each that grows does not shift a later sibling. */
    @Test
    fun aGrowingEachKeepsTheNextSiblingsNode() {
        val s = OpenUISession(basicLibrary(), coroutineContext = Dispatchers.Unconfined)
        s.update("\$rows = [\"a\"]\nroot = Stack([@Each(\$rows, \"r\", TextContent(r)), TextContent(\"tail\")])", false)
        val tail = kids(s).last().id
        s.writeState("\$rows", OpenUIArray(listOf(OpenUIValue.of("a"), OpenUIValue.of("b"))))
        assertEquals(3, kids(s).size)
        assertEquals(tail, kids(s).last().id)
    }

    /** A6: the user's value of a restored `$variable` survives an edit of the message that re-initializes the state. */
    @Test
    fun anEditKeepsTheUsersValueOverTheRestoredOne() {
        val s = OpenUISession(basicLibrary(), initialState = OpenUIStateSnapshot.fromJson("""{"${'$'}count":2}"""), coroutineContext = Dispatchers.Unconfined)
        s.update("\$count = 0\nroot = Stack([TextContent(\"\" + \$count)])", false)
        assertEquals(2.0, s.state["\$count"]?.numberOrNull())
        s.writeState("\$count", OpenUIValue.of(3.0))
        s.replace("\$count = 0\n\$other = 1\nroot = Stack([TextContent(\"edited\"), TextContent(\"\" + \$count)])")
        assertEquals(3.0, s.state["\$count"]?.numberOrNull())
    }

    /** A7: plain data in a prop no view draws as children does not use up the component cap. */
    @Test
    fun dataDoesNotUseUpTheComponentCap() {
        val grid = testComponent("Grid", props = listOf(OpenUIProp.of("data", OpenUIPropType.AnyValue))) {}
        val lib = OpenUILibrary(basicComponents + grid, "Stack")
        val rows = OpenUIArray((0 until 2_000).map { i -> OpenUIArray((0 until 4).map { OpenUIValue.of((i * 4 + it).toDouble()) }) })
        var errors: List<OpenUIError> = emptyList()
        val s = OpenUISession(lib, OpenUIToolProvider { _, _ -> rows }, coroutineContext = Dispatchers.Unconfined, onError = { errors = it })
        s.update("q = Query(\"rows\", {}, [])\nroot = Stack([TextContent(\"before\"), Grid(q), TextContent(\"after\")])", false)
        assertEquals(listOf("TextContent", "Grid", "TextContent"), kids(s).map { it.typeName })
        assertTrue(errors.none { it.code == ErrorCode.SizeLimit }, errors.toString())
    }
}

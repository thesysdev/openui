package com.openui.compose

import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIError

/**
 * A union in a component prop is checked when the program is parsed (native; lang-core leaves a union
 * unchecked; owner verdict a, the shared contract's pinned wording): the first case the value fits gives
 * it, a number or boolean in a union with a plain `string` case is its text, and any other value that
 * fits no case is a parser `type-mismatch` that drops the prop (the component, when the prop is required).
 */
class UnionPropTest {
    private val width = testComponent("Width", props = listOf(
        OpenUIProp.of("w", OpenUIPropType.Union(listOf(OpenUIPropType.Literal(OpenUIValue.of("auto")), OpenUIPropType.Number)), required = true),
    )) {}
    private val label = testComponent("Label", props = listOf(
        OpenUIProp.of("v", OpenUIPropType.Union(listOf(OpenUIPropType.Text, OpenUIPropType.ArrayOf(OpenUIPropType.Text))), required = true),
    )) {}
    private val button = testComponent("Button", props = listOf(OpenUIProp.string("label", required = true), OpenUIProp.of("action", OpenUIPropType.Action))) {}
    private val stack = testComponent("Stack", props = listOf(OpenUIProp.children("children", required = true))) {}
    private val lib = OpenUILibrary(listOf(width, label, button, stack), "Stack")

    private fun run(program: String): Pair<OpenUISession, List<List<OpenUIError>>> {
        val errors = ArrayList<List<OpenUIError>>()
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined, onError = { errors.add(it) })
        s.update(program, false)
        return s to errors
    }

    private fun children(s: OpenUISession): List<OpenUINodeInfo> =
        s.rootInfo!!.slots.first { it.first == "children" }.second.filterIsInstance<OpenUISlotItem.Child>().map { it.info }

    @Test
    fun aValueFittingNoCaseIsAParserTypeMismatchAndDropsTheComponent() {
        val (s, errors) = run("root = Stack([Width(\"auto\"), Width(120), Width(\"wide\")])")
        assertEquals(listOf("auto", "120"), children(s).map { c -> c.props.single { it.first == "w" }.second.toJsString() })
        val e = errors.single().single()
        assertEquals(ErrorCode.TypeMismatch, e.code)
        assertEquals(ErrorSource.Parser, e.source)
        assertEquals("field \"/w\" expects \"auto\" | number but got string", e.message)
        assertEquals("/w", e.path)
        assertEquals("root", e.statementId)
    }

    @Test
    fun aNumberInAUnionWithAStringCaseIsItsText() {
        val (s, errors) = run("root = Stack([Label(5), Label([\"a\"])])")
        val v = children(s).map { c -> c.props.single { it.first == "v" }.second }
        assertEquals(OpenUIValue.of("5"), v[0])
        assertEquals(listOf(OpenUIValue.of("a")), (v[1] as OpenUIArray).items)
        assertEquals(listOf(emptyList()), errors)
    }

    /** Spec 1.0, section 6.3: a plain list of actions is data the component receives as it is, with no error. */
    @Test
    fun aPlainListOfActionsIsData() {
        val (s, errors) = run("root = Stack([Button(\"x\", [@ToAssistant(\"hi\")])])")
        val b = children(s).single()
        assertEquals(listOf("label", "action"), b.props.map { it.first })
        assertEquals(listOf(emptyList()), errors)
    }
}

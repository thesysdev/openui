package com.openui.fixture.nestedlist

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIFunction
import com.openui.compose.LocalOpenUITrigger
import com.openui.compose.OpenUIActionPlan
import com.openui.compose.OpenUIElement
import com.openui.compose.OpenUIError
import com.openui.compose.OpenUIErrorCode
import com.openui.compose.OpenUIErrorSeverity
import com.openui.compose.OpenUIErrorSource
import com.openui.compose.OpenUIForm
import com.openui.compose.LocalOpenUIFormName
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUIRender
import com.openui.compose.OpenUIValue
import com.openui.compose.OpenUIView
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

// Cases a port of a real library (open-intelligent-ui, 55 components) ran into, each against what
// react-lang 1.3 does with the same library and program (captured in jsdom).

/** `string | Node[]`. */
sealed interface PopTrigger {
    @JvmInline value class Text(val v: String) : PopTrigger
    @JvmInline value class Items(val v: List<AnyNode>) : PopTrigger
}

/** Draws its trigger as react's renderNode does. */
@OpenUIComponent
@Composable
fun Pop(trigger: PopTrigger) {
    when (trigger) {
        is PopTrigger.Text -> BasicText(trigger.v)
        is PopTrigger.Items -> Column { trigger.v.forEach { OpenUIRender((it as AnyNode.Any).v) } }
    }
}

/** Shows each child's type and `size` prop, as its parent sees them. */
@OpenUIComponent
@Composable
fun Parent(children: List<AnyNode>) {
    val lines = children.map { c ->
        val v = (c as AnyNode.Any).v
        val el = v as? OpenUIElement
        if (el == null) v.toJson() else "${el.typeName}{\"size\":${el.props["size"]?.toJson() ?: "null"}}"
    }
    BasicText(lines.joinToString(" | "))
}

/** A title. */
@OpenUIComponent
@Composable
fun Title(text: String, size: String? = null) {
    BasicText(text)
}

/** Runs its action when the test presses it. */
@OpenUIComponent
@Composable
fun Trigger(label: String, action: OpenUIActionPlan? = null) {
    val trigger = LocalOpenUITrigger.current
    press = { trigger(label, action, false) }
    BasicText(label)
}

private var press: () -> Unit = {}

/** A card. */
@OpenUIComponent
@Composable
fun Card(title: String, sub: String? = null) {
    BasicText(title + (sub ?: ""))
}

/** The number of items. */
@OpenUIFunction
fun len(xs: List<OpenUIValue>): Double = xs.size.toDouble()

/** The items. */
@OpenUIFunction
fun echo(xs: List<OpenUIValue>): List<OpenUIValue> = xs

/** `number[] | boolean`. */
sealed interface SizeArg {
    @JvmInline value class Numbers(val v: List<Double>) : SizeArg
    @JvmInline value class Flag(val v: Boolean) : SizeArg
}

/** Its size. */
@OpenUIFunction
fun size(v: SizeArg): Double = when (v) { is SizeArg.Numbers -> v.v.size.toDouble(); is SizeArg.Flag -> 1.0 }

/** `any[] | string` (open-intelligent-ui's `@Includes`). */
sealed interface ListOrText {
    @JvmInline value class Items(val v: List<OpenUIValue>) : ListOrText
    @JvmInline value class Text(val v: String) : ListOrText
}

/** True if the list has the item, or the text contains it. */
@OpenUIFunction
fun includes(list: ListOrText, item: OpenUIValue): Boolean = when (list) {
    is ListOrText.Items -> list.v.any { it.toJson() == item.toJson() }
    is ListOrText.Text -> list.v.contains(item.toJsString())
}

/** Not written yet: Kotlin's TODO() throws an Error (NotImplementedError), not an Exception. */
@OpenUIFunction
fun boom(x: String): String = TODO("kaput")

class DogfoodTest {
    private val lib = OpenUILibrary(
        root = ColComponent,
        components = listOf(ColComponent, ColTextComponent, TagComponent, PopComponent, ParentComponent, TitleComponent, TriggerComponent, CardComponent),
        functions = listOf(LenFunction, EchoFunction, SizeFunction, BoomFunction, IncludesFunction),
    )

    private fun available(): Boolean = runCatching { org.jetbrains.skiko.Library.load() }.isSuccess

    private class Run(val texts: () -> String, val errors: List<List<OpenUIError>>)

    private class Drawn(val text: String, val errors: List<List<OpenUIError>>)

    private fun drawn(program: String, steps: (Run, () -> Unit) -> Unit = { _, _ -> }): Drawn? {
        if (!available()) return null
        val errors = ArrayList<List<OpenUIError>>()
        val scene = ImageComposeScene(400, 800, Density(1f)) {
            OpenUIView(program, false, lib, onError = { errors.add(it) })
        }
        var t = 0L
        val settle = { repeat(3) { scene.render(t); t += 16_000_000 } }
        val texts = {
            scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false) }
                .flatMap { n -> n.config.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: emptyList() }.joinToString("")
        }
        try {
            settle()
            val run = Run(texts, errors)
            steps(run, settle)
            return Drawn(texts(), errors.toList())
        } finally {
            scene.close()
        }
    }

    /**
     * react: the lone `Tag` reaches Pop as written (lang-core leaves unions unchecked) and is drawn: "ctde",
     * onError `[]`. Here a value that fits none of the union's cases is a parser type-mismatch and the Pop is left
     * out (owner verdict a: do not copy react's unchecked unions), never a silent drop.
     */
    @Test
    fun aLoneComponentInAStringOrListUnionIsReported() {
        val r = drawn("root = Col([Pop(Tag(\"c\")), Pop(\"t\"), Pop([Tag(\"d\"), \"e\"])])\n") ?: return
        assertEquals("t[tag d]e", r.text)
        val last = r.errors.last()
        assertEquals(listOf("type-mismatch"), last.map { it.code.wire })
        // Checked when the program is parsed, in the shared contract's wording (packages/native-contract intended-diffs.json).
        assertEquals("field \"/trigger\" expects string | array but got object", last.single().message)
    }

    /** react: the Parent sees `Title{"size":"lg"}`, then `Title{"size":"sm"}` after the press. */
    @Test
    fun aParentReadsItsChildsNewPropsWhenOnlyTheChildChanged() {
        val seen = ArrayList<String>()
        drawn("\$s = \"lg\"\nroot = Col([Parent([Title(\"Big\", \$s)]), Trigger(\"go\", @Set(\$s, \"sm\"))])\n") { r, settle ->
            seen.add(r.texts())
            press()
            settle()
            seen.add(r.texts())
        } ?: return
        assertEquals(listOf("Title{\"size\":\"lg\"}go", "Title{\"size\":\"sm\"}go"), seen)
    }

    /** react: "n=3,a" (both nulls kept), onError `[]`. */
    @Test
    fun anAnyListArgumentKeepsItsNullItems() {
        val r = drawn("root = Card(\"n=\" + @Len([null, 1, null]), \"\" + @Echo([null, \"a\"]))\n") ?: return
        assertEquals("n=3,a", r.text)
        assertTrue(r.errors.all { it.isEmpty() }, r.errors.toString())
    }

    /** react: Card "A", sub null, one runtime-error "Evaluating prop \"sub\" on Card failed: @Boom threw: kaput". */
    @Test
    fun aFunctionThrowingAnErrorIsARuntimeError() {
        val r = drawn("root = Card(\"A\", @Boom(\"x\"))\n") ?: return
        assertEquals("A", r.text)
        val last = r.errors.last()
        assertEquals(listOf("runtime-error"), last.map { it.code.wire })
        assertTrue("@Boom threw: " in last.single().message && "kaput" in last.single().message, last.single().message)
    }

    /**
     * react calls `Size(17)`, whose `v.map` throws: Card "A", one runtime-error "... @Size threw: v.map is not a
     * function". A typed function cannot be called with 17 for `number[] | boolean`: the same runtime-error,
     * naming the argument, never a silent null.
     */
    @Test
    fun anArgumentThatFitsNoneOfItsTypesIsARuntimeError() {
        val r = drawn("\$a = 17\nroot = Card(\"A\", \"\" + @Size(\$a))\n") ?: return
        assertEquals("A", r.text)
        val last = r.errors.last()
        assertEquals(listOf("runtime-error"), last.map { it.code.wire })
        assertTrue("@Size threw: " in last.single().message, last.single().message)
    }

    /**
     * react (open-intelligent-ui's `@Includes`, `list: z.union([z.array(z.any()), z.string()])`): `@Includes(17, 1)`
     * calls the function with 17, whose `list.some` throws: Card "A", one runtime-error "... @Includes threw:
     * list.some is not a function". A number is text only in a component prop (owner verdict a), never in a
     * function argument: the same runtime-error here, not `"17".contains("1")`. Text given as text still works.
     */
    @Test
    fun aNumberIsNotTextInAFunctionArgument() {
        val r = drawn("root = Col([Card(\"A\", @Includes(17, 1)), Card(\"B\", @Includes(\"217\", 1))])\n") ?: return
        assertEquals("ABtrue", r.text)
        val last = r.errors.last()
        assertEquals(listOf("runtime-error"), last.map { it.code.wire })
        assertTrue("@Includes threw: " in last.single().message, last.single().message)
        // The error types are reachable from com.openui.compose (an app filters with them).
        assertEquals(listOf(last.single()), last.filter { it.source == OpenUIErrorSource.Runtime && it.code == OpenUIErrorCode.RuntimeError })
        assertEquals(null as OpenUIErrorSeverity?, last.single().severity)
    }

    /** react draws `Pop(17)`'s trigger with renderNode: "17", onError `[]`. In a prop, the union's String case reads it as text. */
    @Test
    fun aNumberIsTextInAUnionProp() {
        val r = drawn("\$n = 17\nroot = Col([Pop(\$n), Pop(17)])\n") ?: return
        assertEquals("1717", r.text)
        assertTrue(r.errors.all { it.isEmpty() }, r.errors.toString())
    }

    /**
     * react `useFormName()` (captured: a Field at page level sees undefined, one in Form("booking") "booking", one
     * in a Form("inner") nested in it "inner"): [LocalOpenUIFormName] reads the innermost form, null outside.
     */
    @Test
    fun theFormNameIsTheInnermostForm() {
        if (!available()) return
        val seen = ArrayList<String?>()
        val scene = ImageComposeScene(100, 100, Density(1f)) {
            seen.add(LocalOpenUIFormName.current)
            OpenUIForm("booking") {
                seen.add(LocalOpenUIFormName.current)
                OpenUIForm("inner") { seen.add(LocalOpenUIFormName.current) }
            }
        }
        try { scene.render(0) } finally { scene.close() }
        assertEquals(listOf(null, "booking", "inner"), seen.take(3))
    }
}

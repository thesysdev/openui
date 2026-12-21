package com.openui.fixture.review

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIFunction
import com.openui.compose.OpenUIBinding
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUISession
import com.openui.compose.OpenUIView
import com.openui.compose.TestScene
import com.openui.compose.rememberOpenUIField
import com.openui.lang.OpenUIError
import com.openui.lang.OpenUIInternalApi
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** A text. */
@OpenUIComponent @Composable fun QTxt(text: String) { BasicText("txt:$text") }

/** A button. */
@OpenUIComponent @Composable fun QBtn(label: String) { BasicText("btn:$label") }

/** A badge. */
@OpenUIComponent @Composable fun QBadge(label: String) { BasicText("badge:$label") }

/** What a QBox holds. */
sealed interface QBoxChild {
    @JvmInline value class T(val v: QTxtComponent) : QBoxChild
    @JvmInline value class B(val v: QBtnComponent) : QBoxChild
}

/** A box of texts and buttons. */
@OpenUIComponent @Composable
fun QBox(children: List<QBoxChild>) {
    Column { children.forEach { when (it) { is QBoxChild.T -> it.v(); is QBoxChild.B -> it.v() } } }
}

/** A bar of buttons. */
@OpenUIComponent @Composable
fun QBar(buttons: List<QBtnComponent>) { Column { buttons.forEach { it() } } }

/** A page. */
@OpenUIComponent @Composable
fun QPage(children: com.openui.compose.OpenUIChildren) { Column { children() } }

/** Labels or values. */
sealed interface QChartData {
    @JvmInline value class Labels(val v: List<String>) : QChartData
    @JvmInline value class Values(val v: List<Double>) : QChartData
}

/** Shows which case it got. */
@OpenUIComponent @Composable
fun QChart(data: QChartData) {
    BasicText(when (data) { is QChartData.Labels -> "labels:${data.v}"; is QChartData.Values -> "values:${data.v}" })
}

/** Words or texts. */
sealed interface QMixedItems {
    @JvmInline value class Words(val v: List<String>) : QMixedItems
    @JvmInline value class Texts(val v: List<QTxtComponent>) : QMixedItems
}

/** Shows which case it got. */
@OpenUIComponent @Composable
fun QMixed(items: QMixedItems) {
    when (items) {
        is QMixedItems.Words -> BasicText("words:${items.v}")
        is QMixedItems.Texts -> Column { BasicText("texts:${items.v.size}"); items.v.forEach { it() } }
    }
}

/** The README's SeatField, showing its value as text. */
@OpenUIComponent @Composable
fun QSeat(name: String, value: OpenUIBinding<String?>) {
    val seat = rememberOpenUIField(name, value)
    BasicText("seat:$name=" + (seat.value ?: ""))
}

/** Fails as a JSON decoder does (kotlinx.serialization's message, the input it read on the next line). */
@OpenUIFunction
fun qDecode(json: String): Double = throw IllegalArgumentException("Unexpected JSON token at offset 0: Expected numeric literal at path: \$\nJSON input: $json")

@RunWith(RobolectricTestRunner::class)
class TypedSlotProbes {
    private val lib = OpenUILibrary(root = QPageComponent, components = listOf(QPageComponent, QBoxComponent, QBarComponent, QTxtComponent,
        QBtnComponent, QBadgeComponent, QChartComponent, QMixedComponent, QSeatComponent), functions = listOf(QDecodeFunction))

    private var errors: List<OpenUIError> = emptyList()

    @OptIn(OpenUIInternalApi::class)
    private fun drawn(program: String): List<String> {
        val session = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined)
        session.update(program, false)
        val scene = TestScene(400, 800, Density(1f)) { OpenUIView(session) }
        try {
            scene.render(0); scene.render(16_000_000); scene.render(32_000_000)
            errors = session.errors
            return scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false) }
                .flatMap { n -> n.config.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: emptyList() }
        } finally {
            scene.close()
        }
    }

    /** QA 57: a component a typed slot does not list is reported as `type-mismatch` (a warning: the rest draws). */
    @Test
    fun aComponentATypedSlotDoesNotListIsReported() {
        val shown = drawn("root = QPage([QBox([QTxt(\"top\"), QBox([QTxt(\"nested text\")]), QBadge(\"not listed\"), QBtn(\"In box\")]), " +
            "QBar([QBtn(\"Ok\"), QTxt(\"not a button\")])])")
        assertEquals(listOf("txt:top", "btn:In box", "btn:Ok"), shown)
        val mismatches = errors.filter { it.code.wire == "type-mismatch" }
        assertEquals(listOf("QBox" to "children", "QBox" to "children", "QBar" to "buttons"), mismatches.map { it.component to it.path }, errors.toString())
        assertTrue(mismatches.any { "got component QBadge" in it.message }, mismatches.toString())
        assertTrue(mismatches.any { "got component QTxt" in it.message && it.component == "QBar" }, mismatches.toString())
    }

    /** QA 59: the case that fits is chosen, also when several cases are lists. */
    @Test
    fun aUnionWithSeveralListCasesKeepsTheFittingOne() {
        assertEquals(listOf("values:[1.0, 2.0]"), drawn("root = QPage([QChart([1, 2])])"))
        assertEquals(listOf("labels:[a, b]"), drawn("root = QPage([QChart([\"a\", \"b\"])])"))
        assertEquals(listOf("words:[w]"), drawn("root = QPage([QMixed([\"w\"])])"))
        assertEquals(listOf("texts:1", "txt:x"), drawn("root = QPage([QMixed([QTxt(\"x\")])])"))
        assertEquals(emptyList(), errors.filter { it.code.wire == "type-mismatch" })
    }

    /** QA 58: a String binding shows a number, boolean or list variable as its text, as react's input does. */
    @Test
    fun aStringFieldShowsANonStringVariableAsText() {
        val shown = drawn("\$n = 5\n\$b = true\n\$l = [\"x\", \"y\"]\nroot = QPage([QSeat(\"n\", \$n), QSeat(\"b\", \$b), QSeat(\"l\", \$l)])")
        assertEquals(listOf("seat:n=5", "seat:b=true", "seat:l=x,y"), shown)
    }

    /** Swift 4: a function's decoding failure reports a short reason, not the decoder's dump of its input. */
    @Test
    fun aDecodingFailureReportsItsFirstLine() {
        drawn("root = QPage([QTxt(\"v\" + @QDecode(\"{secret: 1}\"))])")
        val e = errors.single { it.code.wire == "runtime-error" }
        assertTrue(e.message.endsWith("@QDecode threw: Unexpected JSON token at offset 0: Expected numeric literal at path: \$"), e.message)
    }
}

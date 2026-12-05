package com.openui.compose

import androidx.compose.ui.unit.Density
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIError

/**
 * An Int prop given a fraction (owner verdict b): rounded as JavaScript Math.round, with a `type-mismatch`
 * warning in the shared contract's wording (packages/native-contract intended-diffs.json, props-integer-fraction).
 */
@RunWith(RobolectricTestRunner::class)
class RoundingReportTest {
    private val card = testComponent("Card", props = listOf(OpenUIProp.string("title", required = true), OpenUIProp.number("stars", required = true))) { ctx ->
        if (ctx.number("stars")?.let { it != kotlin.math.floor(it) } == true) ctx.reportRounded("stars")
    }

    @Test
    fun aFractionIsReportedAsTheContractWordsIt() {
        val errors = ArrayList<List<OpenUIError>>()
        val s = OpenUISession(OpenUILibrary(listOf(card), "Card"), coroutineContext = Dispatchers.Unconfined, onError = { errors.add(it) })
        val scene = TestScene(200, 200, Density(1f)) { OpenUIView(s) }
        try {
            s.update("root = Card(\"A\", 2.6)", false)
            scene.render(16_000_000); scene.render(32_000_000)
        } finally { s.deactivate(); scene.close() }
        val e = errors.last().singleOrNull() ?: error(errors.toString())
        assertEquals(ErrorCode.TypeMismatch, e.code)
        assertEquals("Card.stars expects a whole number but got 2.6; it is rounded to 3", e.message)
        assertEquals("Pass a whole number to Card.stars", e.hint)
        assertEquals(ErrorSeverity.Warning, e.severity)
        assertEquals(null, e.statementId)
    }
}

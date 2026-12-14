package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.sp
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
class InlineTextTest {
    @Test
    fun drawsInlineMarksAndOpensOnlyWebLinksThroughTheLocalHandler() {
        val links = RecordingUriHandler()
        val scene = RenderScene(500, 100, Density(1f)) {
            CompositionLocalProvider(LocalUriHandler provides links) {
                OIUInlineText(
                    "[**Web**](https://example.org/) *italic* `code` ~~strike~~ [unsafe](javascript:no) [relative](/no) **open",
                    TextStyle(fontSize = 16.sp),
                )
            }
        }
        try {
            scene.render()
            val text = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false) }
                .flatMap { it.config.getOrNull(SemanticsProperties.Text).orEmpty() }
                .single { it.text.startsWith("Web italic") }
            assertEquals("Web italic code strike unsafe relative **open", text.text)
            assertEquals(1, text.getLinkAnnotations(0, text.length).size)
            assertTrue(text.spanStyles.any { it.item.fontWeight == FontWeight(640) })
            assertTrue(text.spanStyles.any { it.item.fontStyle == FontStyle.Italic })
            assertTrue(text.spanStyles.any { it.item.fontFamily == FontFamily.Monospace })
            assertTrue(text.spanStyles.any { it.item.textDecoration == TextDecoration.LineThrough })
            for (type in listOf(PointerEventType.Press, PointerEventType.Release)) {
                scene.sendPointerEvent(type, Offset(15f, 10f))
                scene.render()
            }
            assertEquals(listOf("https://example.org/"), links.opened)
        } finally {
            scene.close()
        }
    }
}

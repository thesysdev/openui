package com.openui.intelligentui

import androidx.compose.ui.graphics.asAndroidBitmap
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUIView
import org.junit.Assume
import java.io.File
import kotlin.test.Test
import kotlin.test.assertTrue

/**
 * Not a test: a tool that draws every example program of fixtures/Examples to a PNG, in light and in
 * dark, 800dp wide at scale 2, as tall as the program. Skipped unless the `oiu.shots` system property
 * names the folder to write to; the build passes `-Poiu.shots=<dir>` on as that property:
 *
 * ```
 * ./gradlew :openui-intelligent-ui:test --tests '*ScreenshotTool*' -Poiu.shots=/path/to/shots
 * ```
 *
 * Writes `<Example>-light.png` and `<Example>-dark.png`. Images draw their placeholder (the tool loads
 * nothing from the network) and links open nothing.
 */
@RunWith(RobolectricTestRunner::class)
class ScreenshotTool {
    private companion object {
        const val WIDTH_DP = 800
        const val SCALE = 2f
        /** The tallest a shot is drawn, in dp, while it is measured. */
        const val MAX_HEIGHT_DP = 6000
        /** The margin around the program, in dp, in the theme's canvas colour. */
        const val MARGIN_DP = 16
    }

    @Test
    fun drawEveryExample() {
        val folder = System.getProperty("oiu.shots")?.takeIf { it.isNotBlank() }
        Assume.assumeTrue("set -Poiu.shots=<dir> to draw the example programs", folder != null)
        val out = File(checkNotNull(folder)).apply { mkdirs() }
        for (name in GalleryTest.examples()) {
            val program = Render.example(name)
            for (dark in listOf(false, true)) {
                val file = File(out, "$name-${if (dark) "dark" else "light"}.png")
                file.writeBytes(shot(program, dark))
            }
        }
        assertTrue(out.listFiles().orEmpty().count { it.extension == "png" } >= GalleryTest.examples().size * 2)
    }

    /** [program] drawn in light or [dark] mode as PNG bytes: first measured, then drawn at its height. */
    private fun shot(program: String, dark: Boolean): ByteArray {
        var height = 0
        render(program, dark, MAX_HEIGHT_DP) { height = it }
        val fit = ((height / SCALE).toInt() + 1).coerceIn(1, MAX_HEIGHT_DP)
        return render(program, dark, fit) {}
    }

    private fun render(program: String, dark: Boolean, heightDp: Int, measured: (Int) -> Unit): ByteArray {
        val theme = IntelligentTheme.of(dark)
        val scene = RenderScene((WIDTH_DP * SCALE).toInt(), (heightDp * SCALE).toInt(), Density(SCALE)) {
            CompositionLocalProvider(
                LocalUriHandler provides RecordingUriHandler(),
                LocalIntelligentUIImageLoader provides IntelligentUIImageLoader { null },
            ) {
                IntelligentUITheme(theme = theme) {
                    Box(
                        Modifier.fillMaxWidth().wrapContentHeight().background(theme.colors.canvas)
                            .onSizeChanged { measured(it.height) }.padding(MARGIN_DP.dp),
                    ) {
                        OpenUIView(program, false, OpenUILibrary.IntelligentUI)
                    }
                }
            }
        }
        try {
            // A few frames: the view composes, lays out and settles its first animations.
            var time = 0L
            repeat(30) { time += 16_000_000L; scene.render(time) }
            return java.io.ByteArrayOutputStream().also { out ->
                scene.frame(time + 16_000_000L).asAndroidBitmap().compress(android.graphics.Bitmap.CompressFormat.PNG, 100, out)
            }.toByteArray()
        } finally {
            scene.close()
        }
    }
}

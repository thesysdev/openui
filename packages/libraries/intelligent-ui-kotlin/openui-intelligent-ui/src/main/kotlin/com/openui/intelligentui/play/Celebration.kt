package com.openui.intelligentui

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.LocalOpenUIIsStreaming
import kotlinx.coroutines.currentCoroutineContext

internal class CelebrationTrigger {
    private var previous: Boolean? = null

    internal fun update(condition: Boolean, paused: Boolean): Boolean {
        if (paused) return false
        val burst = previous == false && condition
        previous = condition
        return burst
    }
}

private const val BURST_MS = 2200f
private val fallEasing = CubicBezierEasing(0.2f, 0.6f, 0.4f, 1f)

/** Bursts confetti when its condition turns true, e.g. Celebration($score == 5) at the end of a quiz. */
@OpenUIName("Celebration")
@OpenUIComponent
@Composable
public fun OIUCelebration(`when`: Boolean, modifier: Modifier = Modifier) {
    val paused = LocalOpenUIIsStreaming.current
    val trigger = remember { CelebrationTrigger() }
    val time = remember { mutableFloatStateOf(BURST_MS) }
    var burst by remember { mutableIntStateOf(0) }
    // GAP: the runtime exposes no message-wide input observer here. A false-to-true
    // transition is required, but an external state update can also cause one.
    LaunchedEffect(`when`, paused) {
        if (trigger.update(`when`, paused)) burst++
    }
    LaunchedEffect(burst) {
        if (burst == 0) return@LaunchedEffect
        val motion = currentCoroutineContext()[MotionDurationScale]
        if (motion?.scaleFactor == 0f) return@LaunchedEffect
        val scale = motion?.scaleFactor ?: 1f
        val start = withFrameNanos { it }
        try {
            do {
                time.floatValue = withFrameNanos { (it - start) / 1_000_000f } / scale
            } while (time.floatValue < BURST_MS && motion?.scaleFactor != 0f)
        } finally {
            time.floatValue = BURST_MS
        }
    }

    val colors = IntelligentUITheme.colors.charts
    val window = LocalWindowInfo.current.containerSize
    // Drawing outside the zero-size anchor leaves sibling layout and hit testing alone.
    val anchor = remember { mutableStateOf(Offset.Zero) }
    Canvas(modifier.zIndex(1f).onGloballyPositioned { anchor.value = it.positionInWindow() }.size(0.dp)) {
        val elapsed = time.floatValue
        if (elapsed >= BURST_MS) return@Canvas
        val origin = anchor.value
        clipRect(-origin.x, -origin.y, window.width - origin.x, window.height - origin.y) {
            for (i in 0 until 70) {
                val fraction = (elapsed - (i % 10) * 40) / (1200 + (i * 53) % 900)
                if (fraction !in 0f..1f) continue
                val progress = fallEasing.transform(fraction)
                val drift = (((i * 71) % 200) - 100).dp.toPx()
                val piece = Size(8.dp.toPx(), 12.dp.toPx())
                val point = Offset(
                    window.width * ((i * 37) % 100) / 100f + drift * progress,
                    window.height * 1.05f * progress - piece.height,
                ) - origin
                rotate(((i * 97) % 720) * progress, pivot = point + Offset(piece.width / 2, piece.height / 2)) {
                    drawRoundRect(
                        colors[i % colors.size], point, piece, CornerRadius(2.dp.toPx()),
                        alpha = 1f - 0.3f * progress,
                    )
                }
            }
        }
    }
}

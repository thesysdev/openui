package com.openui.intelligentui

import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIBinding
import com.openui.compose.rememberOpenUIField
import kotlin.math.floor

/** Countdown with start, pause and reset. It counts the bound seconds down to 0, so other statements can react, e.g. $left == 0. */
@OpenUIName("Timer")
@OpenUIComponent
@Composable
public fun OIUTimer(
    seconds: OpenUIBinding<Double>,
    modifier: Modifier = Modifier,
    label: String? = null,
) {
    val field = rememberOpenUIField(rememberOIUFieldName(label), seconds)
    val liveField by rememberUpdatedState(field)
    val left = timerSeconds(field.value)
    // Saved: a running timer keeps running through a rotation (the seconds left are the field's value).
    var startedAt by rememberSaveable { mutableStateOf<Double?>(null) }
    var running by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(running, field.enabled) {
        if (!running || !field.enabled) return@LaunchedEffect
        var previous = withFrameNanos { it }
        while (running) {
            val now = withFrameNanos { it }
            val elapsed = (now - previous) / 1_000_000_000L
            val current = timerSeconds(liveField.value)
            if (current == 0.0) {
                running = false
            } else if (elapsed > 0) {
                previous += elapsed * 1_000_000_000L
                val next = (current - elapsed).coerceAtLeast(0.0)
                liveField.value = next
                if (next == 0.0) running = false
            }
        }
    }

    val theme = IntelligentUITheme.current
    val colors = theme.colors
    // As wide as its clock and buttons; a container that stretches it puts the buttons at its end.
    FlowRow(
        modifier.border(1.dp, colors.border, RoundedCornerShape(theme.radii.lg))
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = TimerArrangement,
        verticalArrangement = Arrangement.spacedBy(12.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            Modifier.semantics(mergeDescendants = true) {
                if (label.isNullOrEmpty()) contentDescription = "Timer"
            },
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            if (!label.isNullOrEmpty()) BasicText(label, style = oiuFieldLabelStyle())
            BasicText(
                timerClock(left),
                style = theme.typography.title2xl.copy(
                    color = if (left == 0.0 && startedAt != null) colors.success else colors.ink,
                    fontSize = 32.sp, lineHeight = 35.sp, fontFeatureSettings = "tnum",
                ),
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            // Upstream's two Buttons: solid sm, then ghost sm.
            OIUButtonView(
                label = when {
                    running -> "Pause"
                    startedAt != null && left > 0 -> "Resume"
                    else -> "Start"
                },
                look = OIUButtonLook(OIUButtonVariant.solid, OIUButtonSize.sm),
                onClick = {
                    if (!running && startedAt == null) startedAt = left
                    running = !running
                },
                icon = if (running) "pause" else "play",
                enabled = field.enabled && left > 0,
            )
            OIUButtonView(
                label = "Reset",
                look = OIUButtonLook(OIUButtonVariant.ghost, OIUButtonSize.sm),
                onClick = {
                    running = false
                    startedAt?.let { field.value = it }
                    startedAt = null
                },
                icon = "rotate-ccw",
                enabled = field.enabled && startedAt != null,
            )
        }
    }
}

/** The clock at the start of the line and the buttons at its end, at least 12dp apart (CSS space-between with a gap). */
private object TimerArrangement : Arrangement.Horizontal {
    override val spacing = 12.dp
    override fun Density.arrange(totalSize: Int, sizes: IntArray, layoutDirection: LayoutDirection, outPositions: IntArray) =
        with(Arrangement.SpaceBetween) { arrange(totalSize, sizes, layoutDirection, outPositions) }
}

private fun timerSeconds(value: Double): Double =
    if (value.isFinite() && value > 0) floor(value) else 0.0

internal fun timerClock(value: Double): String {
    val seconds = timerSeconds(value)
    val hours = floor(seconds / 3600)
    val minutes = (seconds % 3600 / 60).toInt()
    val rest = (seconds % 60).toInt().toString().padStart(2, '0')
    if (hours == 0.0) return "$minutes:$rest"
    val hourText = java.math.BigDecimal.valueOf(hours).toBigInteger().toString()
    return "$hourText:${minutes.toString().padStart(2, '0')}:$rest"
}

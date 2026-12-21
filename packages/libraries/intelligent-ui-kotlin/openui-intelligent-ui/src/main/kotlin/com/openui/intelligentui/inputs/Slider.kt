package com.openui.intelligentui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.key.*
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.constrainWidth
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIBinding
import com.openui.compose.rememberOpenUIField
import java.math.BigDecimal
import java.math.RoundingMode
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.roundToInt

public data class OIUSliderMark(public val value: Double, public val label: String)

/** Shows label and value; unit like "%" or "$" formats the value. */
@OpenUIName("Slider")
@OpenUIComponent
@Composable
public fun OIUSlider(
    value: OpenUIBinding<Double>,
    min: Double,
    max: Double,
    modifier: Modifier = Modifier,
    step: Double? = null,
    label: String? = null,
    unit: String? = null,
    marks: List<OIUSliderMark>? = null,
) {
    val field = rememberOpenUIField(rememberOIUFieldName(label), value)
    val range = remember(min, max, step) { SliderRange(min, max, step) }
    val theme = IntelligentUITheme.current
    val shown = range.clamp(field.value)
    val readout = remember(shown, unit) { sliderReadout(shown, unit.orEmpty()) }
    Column(modifier.fillMaxWidth()) {
        if (!label.isNullOrEmpty() || !unit.isNullOrEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                BasicText(label.orEmpty(), Modifier.weight(1f), style = theme.typography.body.copy(
                    color = theme.colors.ink, fontSize = 13.sp, lineHeight = 18.sp,
                ))
                BasicText(readout, style = theme.typography.textXs.copy(
                    color = theme.colors.ink, fontWeight = theme.typography.medium, fontFeatureSettings = "tnum",
                ), maxLines = 1)
            }
        }
        SliderTrack(range = range, value = shown, enabled = field.enabled, label = label?.takeIf { it.isNotEmpty() } ?: "Value", readout = readout) {
            if (field.enabled && it != field.value) field.value = it
        }
        val visibleMarks = marks.orEmpty().filter { it.value in range.min..range.max }
        if (visibleMarks.isNotEmpty()) SliderMarks(visibleMarks, range)
    }
}

internal class SliderRange(min: Double, max: Double, step: Double?) {
    val min: Double = min.takeIf { it.isFinite() } ?: 0.0
    val max: Double = max.takeIf { it.isFinite() && it > this.min } ?: (this.min + 100)
    private val step: Double = step?.takeIf { it.isFinite() && it > 0 } ?: 1.0
    private val origin = BigDecimal.valueOf(this.min)
    private val interval = BigDecimal.valueOf(this.step)
    private val span = BigDecimal.valueOf(this.max).subtract(origin)
    private val lastIndex = span.divide(interval, 0, RoundingMode.DOWN)
    val accessibilitySteps: Int = if (
        lastIndex > BigDecimal.ONE && lastIndex <= BigDecimal.valueOf(Int.MAX_VALUE.toLong()) &&
        lastIndex.multiply(interval).compareTo(span) == 0
    ) lastIndex.toInt() - 1 else 0

    fun clamp(value: Double): Double = if (value.isFinite()) value.coerceIn(min, max) else min

    fun fraction(value: Double): Double {
        val span = max - min
        return when {
            span == 0.0 -> 0.0
            span.isFinite() -> (clamp(value) - min) / span
            else -> (clamp(value) / 2 - min / 2) / (max / 2 - min / 2)
        }
    }

    fun at(fraction: Double): Double {
        val ratio = fraction.coerceIn(0.0, 1.0)
        return snap(min * (1 - ratio) + max * ratio)
    }

    fun snap(value: Double): Double = fromIndex(index(value, RoundingMode.HALF_UP))

    fun move(value: Double, forward: Boolean): Double {
        val rounding = if (forward) RoundingMode.FLOOR else RoundingMode.CEILING
        val delta = if (forward) BigDecimal.ONE else BigDecimal.ONE.negate()
        return fromIndex(index(value, rounding).add(delta))
    }

    private fun index(value: Double, rounding: RoundingMode): BigDecimal =
        BigDecimal.valueOf(clamp(value)).subtract(origin).divide(interval, 0, rounding)

    private fun fromIndex(index: BigDecimal): Double =
        origin.add(index.coerceIn(BigDecimal.ZERO, lastIndex).multiply(interval)).toDouble()
}

private fun sliderReadout(value: Double, unit: String): String {
    val number = NumberFormat.getNumberInstance(Locale.US).apply {
        maximumFractionDigits = 2
        roundingMode = RoundingMode.HALF_UP
    }.format(value)
    return if (unit.firstOrNull()?.let { it in "$€£¥₹" } == true) unit + number else number + unit
}

@Composable
private fun SliderTrack(
    range: SliderRange,
    value: Double,
    enabled: Boolean,
    label: String,
    readout: String,
    change: (Double) -> Unit,
) {
    val theme = IntelligentUITheme.current
    val requester = remember { FocusRequester() }
    var focused by remember { mutableStateOf(false) }
    var width by remember { mutableIntStateOf(0) }
    var dragX by remember { mutableFloatStateOf(0f) }
    val inset = with(LocalDensity.current) { 12.dp.toPx() }
    val move = rememberUpdatedState<(Float) -> Unit> { x ->
        val travel = width - 2 * inset
        if (enabled && travel > 0) change(range.at(((x - inset) / travel).toDouble()))
    }
    val drag = rememberDraggableState { delta ->
        dragX += delta
        move.value(dragX)
    }
    val low = range.min.toFloat()
    val high = range.max.toFloat()
    val normalized = !low.isFinite() || !high.isFinite() || low == high
    Canvas(
        Modifier.fillMaxWidth().height(40.dp).onSizeChanged { width = it.width }
            .semantics {
                contentDescription = label
                stateDescription = readout
                progressBarRangeInfo = if (normalized) ProgressBarRangeInfo(range.fraction(value).toFloat(), 0f..1f, range.accessibilitySteps)
                    else ProgressBarRangeInfo(value.toFloat(), low..high, range.accessibilitySteps)
                if (enabled) setProgress { target ->
                    if (!target.isFinite()) return@setProgress false
                    val next = if (normalized) range.at(target.toDouble()) else range.snap(target.toDouble())
                    if (next == value) return@setProgress false
                    change(next)
                    true
                } else disabled()
            }
            .focusRequester(requester).onFocusChanged { focused = it.isFocused }
            .onKeyEvent {
                if (!enabled || it.type != KeyEventType.KeyDown) return@onKeyEvent false
                change(when (it.key) {
                    Key.DirectionLeft, Key.DirectionDown -> range.move(value, false)
                    Key.DirectionRight, Key.DirectionUp -> range.move(value, true)
                    Key.MoveHome -> range.min
                    Key.MoveEnd -> range.at(1.0)
                    else -> return@onKeyEvent false
                })
                true
            }.focusable(enabled)
            .draggable(drag, Orientation.Horizontal, enabled = enabled, onDragStarted = { position ->
                requester.requestFocus()
                dragX = position.x
                move.value(dragX)
            })
            .pointerInput(enabled) {
                if (enabled) detectTapGestures { position ->
                    requester.requestFocus()
                    move.value(position.x)
                }
            },
    ) {
        val radius = 12.dp.toPx().coerceAtMost(size.width / 2)
        val trackTop = center.y - radius
        drawRoundRect(theme.colors.rangeTrack, Offset(0f, trackTop), Size(size.width, 2 * radius), CornerRadius(radius))
        if (focused) drawRoundRect(theme.colors.focus, Offset(0f, trackTop), Size(size.width, 2 * radius),
            CornerRadius(radius), style = Stroke(2.dp.toPx()))
        val travel = (size.width - 2 * inset).coerceAtLeast(0f)
        val x = inset.coerceAtMost(center.x) + travel * range.fraction(value).toFloat()
        drawCircle(theme.colors.rangeThumb, 9.dp.toPx().coerceAtMost(center.x), Offset(x, center.y))
    }
}

@Composable
private fun SliderMarks(marks: List<OIUSliderMark>, range: SliderRange) {
    val theme = IntelligentUITheme.current
    Layout(
        content = {
            marks.forEach { mark ->
                BasicText(mark.label, style = theme.typography.textXs.copy(
                    color = theme.colors.muted, fontSize = 11.sp, fontFeatureSettings = "tnum",
                ), maxLines = 1)
            }
        },
        modifier = Modifier.fillMaxWidth().height(18.dp),
    ) { measurables, constraints ->
        val labels = measurables.map { it.measure(constraints.copy(minWidth = 0, minHeight = 0)) }
        val width = constraints.constrainWidth(labels.maxOfOrNull { it.width } ?: 0)
        val height = constraints.minHeight
        val inset = 12.dp.toPx().coerceAtMost(width / 2f)
        layout(width, height) {
            labels.forEachIndexed { index, label ->
                val x = inset + (width - 2 * inset) * range.fraction(marks[index].value)
                label.place((x - label.width / 2.0).roundToInt().coerceIn(0, width - label.width), (height - label.height) / 2)
            }
        }
    }
}

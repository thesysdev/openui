// Carousel: upstream's lib/Carousel over react-components' carousel. A horizontal track that scrolls
// and snaps to its items, fades at an edge with more items behind it, and shows round Previous and
// Next buttons there; on a touch screen the row is swiped, as upstream hides the buttons under
// `(hover: none)`. Each child is an item of the same width, top-aligned.
package com.openui.intelligentui

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.snapping.SnapLayoutInfoProvider
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import kotlinx.coroutines.launch
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.roundToInt

/** Horizontal row that scrolls and snaps, each child an item itemWidth px wide (default 240): photos, cards, options, days. */
@OpenUIName("Carousel")
@OpenUIComponent
@Composable
public fun OIUCarousel(children: List<OIUNode>, modifier: Modifier = Modifier, itemWidth: Double? = null, gap: Double? = null) {
    val gapDp = space(gap) ?: IntelligentUITheme.spacing.group
    val wanted = carouselItemWidth(itemWidth)
    val scroll = rememberScrollState()
    // The items are composed here, with the rest of the message, and sized when the track is measured:
    // composing them while measuring (BoxWithConstraints) draws them a pass late, when a streamed
    // message's values may already have been made again (see rememberOIUDraw).
    val track = remember { CarouselTrack() }
    val snap = remember(scroll, track) { CarouselSnap(scroll, track) }
    Box(modifier.fillMaxWidth()) {
        val items = rememberOIUItemSlots(children)
        CompositionLocalProvider(LocalOIUCell provides true) {
            Layout(
                contents = items,
                modifier = Modifier
                    .semantics { role = Role.Carousel }
                    .carouselFade(scroll)
                    // The width the items are sized against, read before the scroll unbounds it.
                    .layout { measurable, constraints ->
                        track.viewport = constraints.maxWidth
                        val placeable = measurable.measure(constraints)
                        layout(placeable.width, placeable.height) { placeable.place(0, 0) }
                    }
                    .horizontalScroll(scroll, flingBehavior = rememberSnapFlingBehavior(snap)),
            ) { slots, constraints ->
                // An item is at most 85% of the track, so the next one always peeks in.
                val w = wanted.roundToPx().let { if (track.viewport == Constraints.Infinity) it else minOf(it, (track.viewport * 0.85f).roundToInt()) }
                val g = gapDp.roundToPx()
                track.step = (w + g).toFloat()
                val placeables = slots.flatten().map { it.measure(Constraints(w, w, 0, constraints.maxHeight)) }
                val width = placeables.size * w + max(0, placeables.size - 1) * g
                val height = placeables.maxOfOrNull { it.height } ?: 0
                layout(width, height) { placeables.forEachIndexed { i, p -> p.placeRelative(i * (w + g), 0) } }
            }
        }
        if (LocalInputModeManager.current.inputMode != InputMode.Touch) {
            val scope = rememberCoroutineScope()
            fun go(forward: Boolean) = scope.launch { scroll.animateScrollTo(carouselTarget(scroll.value, scroll.maxValue, track.step, forward)) }
            // Read as derived state: the arrows come and go at the ends, not on every scrolled pixel.
            val behind by remember(scroll) { derivedStateOf { scroll.value > 0 } }
            val ahead by remember(scroll) { derivedStateOf { scroll.value < scroll.maxValue } }
            if (behind) {
                CarouselArrow(previous = true, onClick = { go(forward = false) }, Modifier.align(Alignment.CenterStart))
            }
            if (ahead) {
                CarouselArrow(previous = false, onClick = { go(forward = true) }, Modifier.align(Alignment.CenterEnd))
            }
        }
    }
}

/** The track as last measured: the width its items are sized against, and the distance from one item to the next, in px. */
private class CarouselTrack {
    var viewport: Int = Constraints.Infinity
    var step: Float = 0f
}

/** Upstream's item width: itemWidth px, 80 to 640, 240 by default. */
internal fun carouselItemWidth(itemWidth: Double?): Dp {
    val w = itemWidth?.takeIf { !it.isNaN() } ?: 240.0
    return w.coerceIn(80.0, 640.0).toFloat().dp
}

/**
 * Where an arrow scrolls to from [position]: the item after (or before) the first fully visible one,
 * items [step] px apart, within 0 to [max].
 */
internal fun carouselTarget(position: Int, max: Int, step: Float, forward: Boolean): Int {
    if (step <= 0f) return position
    val index = position / step
    // A settled position may be a pixel off an item's edge.
    val nearest = Math.round(index).toFloat()
    val first = if (kotlin.math.abs(position - nearest * step) <= 1f) nearest else kotlin.math.ceil(index)
    val next = if (forward) first + 1 else first - 1
    return (next * step).roundToInt().coerceIn(0, max)
}

/** Snaps the track to an item's leading edge, in the fling's direction. */
private class CarouselSnap(private val scroll: ScrollState, private val track: CarouselTrack) : SnapLayoutInfoProvider {
    override fun calculateSnapOffset(velocity: Float): Float {
        val step = track.step
        if (step <= 0f) return 0f
        val position = scroll.value.toFloat()
        val before = floor(position / step) * step - position
        val after = before + step
        val offset = when {
            velocity > 0f -> after
            velocity < 0f -> before
            else -> if (-before <= after) before else after
        }
        return offset.coerceIn(-position, scroll.maxValue - position)
    }
}

/** Fades an edge of the track out where more items lie behind it: 40dp, at most half the track. */
private fun Modifier.carouselFade(scroll: ScrollState): Modifier =
    graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }.drawWithContent {
        drawContent()
        val width = minOf(40.dp.toPx(), size.width / 2)
        // The track starts at the right in a right-to-left layout: items scrolled past are there.
        val rtl = layoutDirection == LayoutDirection.Rtl
        val fadeLeft = if (rtl) scroll.value < scroll.maxValue else scroll.value > 0
        val fadeRight = if (rtl) scroll.value > 0 else scroll.value < scroll.maxValue
        if (fadeLeft) {
            drawRect(Brush.horizontalGradient(listOf(Color.Transparent, Color.Black), 0f, width), size = Size(width, size.height), blendMode = BlendMode.DstIn)
        }
        if (fadeRight) {
            val left = size.width - width
            drawRect(Brush.horizontalGradient(listOf(Color.Black, Color.Transparent), left, size.width), Offset(left, 0f), Size(width, size.height), blendMode = BlendMode.DstIn)
        }
    }

/** Upstream's `0 2px 12px rgb(0 0 0 / 8%)` under the arrows. */
private val ArrowShadow = listOf(IntelligentShadow(0.dp, 2.dp, 12.dp, 0.dp, Color.Black.copy(alpha = 0.08f)))

/** A round, frosted Previous or Next button inside the track's edge. */
@Composable
private fun CarouselArrow(previous: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val colors = IntelligentUITheme.colors
    val label = if (previous) "Previous" else "Next"
    Box(
        modifier
            .padding(horizontal = 8.dp)
            .size(34.dp)
            .oiuShadow(ArrowShadow, CircleShape)
            .oiuPressable(onClick = onClick, shape = CircleShape)
            .semantics { contentDescription = label }
            .background(colors.glass, CircleShape)
            .border(1.dp, colors.glassRing, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        LucideIcon(if (previous) "chevron-left" else "chevron-right", 16.dp, colors.ink)
    }
}

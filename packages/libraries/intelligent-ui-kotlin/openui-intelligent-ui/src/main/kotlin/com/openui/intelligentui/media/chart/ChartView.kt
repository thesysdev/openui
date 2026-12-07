package com.openui.intelligentui.media.chart

import androidx.compose.ui.unit.Density
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp
import com.openui.intelligentui.oiuShadow
import kotlin.math.ceil
import kotlin.math.roundToInt
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.foundation.ScrollState
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.openui.intelligentui.IntelligentUITheme
import kotlin.math.cos
import kotlin.math.sin

/** A chart's plot laid out in a room of some width and height (dp): its geometry and the space around it. */
private class ChartLayout(
    val geometry: ChartGeometry,
    val left: Float,
    val top: Float,
    val right: Float,
    val bottom: Float,
    /** The width of the plot. Wider than the room beside the y axis when [scrolls]. */
    val contentWidth: Float,
    val scrolls: Boolean,
    val labels: ChartAxisLabels?,
)

/** A pointer's hit and where the pointer was, in the plot's own pixels (before any scroll). */
private class ChartPointer(val hit: ChartHit, val position: Offset)

@Composable
internal fun ChartView(model: ChartData, modifier: Modifier = Modifier) {
    val theme = IntelligentUITheme.current
    val palette = theme.colors.charts
    // Upstream's tick labels: 12 on a line of 15.
    val axisStyle = theme.typography.caption.copy(color = theme.colors.muted, lineHeight = 15.sp)
    val measurer = rememberTextMeasurer()
    val polar = model.kind.isPolar
    val legendKeys = if (polar) model.slices.map { it.label } else model.seriesKeys
    // Saved: the series a reader turned off stay off through a rotation or a scroll out of a lazy list.
    var hidden by rememberSaveable(model.kind, legendKeys, stateSaver = HiddenSeriesSaver) { mutableStateOf(emptySet<String>()) }
    var room by remember { mutableStateOf(IntSize.Zero) }
    val density = LocalDensity.current
    val layout = remember(model, room, hidden, measurer, axisStyle, density) {
        with(density) { chartLayout(model, room.width / density.density, room.height / density.density, hidden, measurer, axisStyle) }
    }
    val geometry = layout.geometry
    var pointer by remember(geometry) { mutableStateOf<ChartPointer?>(null) }
    val hit = pointer?.hit
    val scroll = rememberScrollState()
    val visible = geometry.legend.filterNot { it.hidden }
    val summary = buildString {
        append(model.kind.name.replaceFirstChar { it.uppercase() })
        append(if (model.stacked) " chart, stacked" else " chart")
        append(", ")
        append(model.rows.size)
        append(if (model.rows.size == 1) " row" else " rows")
        append(" by ")
        append(model.categoryKey)
        if (visible.isNotEmpty()) {
            append(", ")
            append(visible.joinToString { it.label })
        }
    }
    // A mouse shows the values under it as it moves. A finger shows them where it presses and as it
    // drags, and they stay when it lifts; a tap on what is already shown puts it away. A drag another
    // gesture took (the plot's own scroll, the page's) leaves what was shown as it was.
    val hover = Modifier.pointerInput(geometry, density, layout) {
        awaitPointerEventScope {
            var before: ChartPointer? = null
            var taken = false
            var moved = false
            while (true) {
                val event = awaitPointerEvent(PointerEventPass.Final)
                val change = event.changes.firstOrNull() ?: continue
                val point = ChartPoint(change.position.x / density.density, change.position.y / density.density - layout.top)
                fun at(): ChartPointer? = geometry.hit(point)?.let { ChartPointer(it, change.position) }
                val mouse = change.type == PointerType.Mouse
                when (event.type) {
                    PointerEventType.Exit -> if (mouse) pointer = null
                    PointerEventType.Enter -> if (mouse) pointer = at()
                    PointerEventType.Press -> if (!mouse) {
                        before = pointer
                        taken = false
                        moved = false
                        pointer = at()
                    }
                    PointerEventType.Move -> when {
                        mouse -> pointer = at()
                        taken || !change.pressed -> Unit
                        change.isConsumed -> {
                            taken = true
                            pointer = before
                        }
                        else -> at().let { next ->
                            if (next?.hit != pointer?.hit) moved = true
                            pointer = next
                        }
                    }
                    PointerEventType.Release -> when {
                        mouse -> if (!change.isConsumed) pointer = at()
                        taken -> Unit
                        change.isConsumed -> pointer = before
                        else -> at().let { next -> pointer = if (!moved && before?.hit == next?.hit) null else next }
                    }
                }
            }
        }
    }
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val polarSize = if (maxWidth >= 400.dp) (maxWidth - theme.spacing.group) / 2 else maxWidth
        // A given height is the whole chart's, its legend included (as upstream); the plot takes what is left.
        val given = model.height?.coerceAtMost(32_000.0)?.dp.takeIf { !polar }
        val plot = @Composable { fill: Modifier? ->
            val plotModifier = when {
                polar -> Modifier.size(polarSize.coerceAtMost(300.dp))
                fill != null -> Modifier.fillMaxWidth().then(fill)
                else -> Modifier.fillMaxWidth().height(given ?: 296.dp)
            }
            Box(plotModifier.onSizeChanged { room = it }) {
                if (geometry is PolarGeometry) {
                    Canvas(Modifier.matchParentSize().semantics { contentDescription = summary }.then(hover)) {
                        scale(this.density, pivot = Offset.Zero) { drawPolar(geometry, palette, theme.colors.surface, hit) }
                    }
                } else if (geometry is CartesianGeometry) {
                    // The plot is drawn left to right in every layout direction, its y axis on the left.
                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                        Row(Modifier.matchParentSize()) {
                            Canvas(Modifier.width(layout.left.dp).fillMaxHeight()) {
                                layout.labels?.let { drawYLabels(geometry, it, layout.top * this.density) }
                            }
                            // Categories that do not fit side by side scroll under the y axis, as upstream.
                            Box(Modifier.weight(1f).fillMaxHeight().scrollEdgeFade(scroll, layout.scrolls).horizontalScroll(scroll, enabled = layout.scrolls)) {
                                Canvas(
                                    Modifier.width((layout.contentWidth + layout.right).dp).fillMaxHeight()
                                        .semantics { contentDescription = summary }.then(hover),
                                ) {
                                    translate(0f, layout.top * this.density) {
                                        scale(this.density, pivot = Offset.Zero) {
                                            val category = hit?.let { model.categories.indexOf(model.rows[it.rowIndex].label) }
                                            drawCartesian(geometry, palette, theme.colors.border, theme.colors.canvas,
                                                theme.colors.ink, hit, category)
                                        }
                                        layout.labels?.let { drawXLabels(geometry, it, layout.right * this.density) }
                                    }
                                }
                            }
                        }
                    }
                }
                if (model.kind == ChartKind.scatter && model.seriesKeys.isEmpty()) {
                    BasicText("No data available", Modifier.align(Alignment.Center), style = axisStyle)
                }
                pointer?.let { shown ->
                    // Beside the pointer: to its right, or to its left where the right has no room, and inside the chart.
                    val anchor = Offset(
                        shown.position.x + if (polar) 0f else layout.left * density.density - scroll.value,
                        shown.position.y,
                    )
                    ChartTooltip(shown.hit, palette, Modifier.align(Alignment.TopStart).layout { measurable, constraints ->
                        val edge = 8.dp.roundToPx()
                        val gap = 20.dp.roundToPx()
                        val card = measurable.measure(Constraints(maxWidth = (constraints.maxWidth - 2 * edge).coerceAtLeast(0)))
                        val x = (anchor.x + gap).roundToInt().let {
                            if (it + card.width + edge > room.width) (anchor.x - gap).roundToInt() - card.width else it
                        }
                        layout(0, 0) {
                            card.place(
                                x.coerceIn(edge, (room.width - edge - card.width).coerceAtLeast(edge)),
                                anchor.y.roundToInt().coerceIn(edge, (room.height - edge - card.height).coerceAtLeast(edge)),
                            )
                        }
                    })
                }
            }
        }
        val toggle = { key: String -> hidden = model.toggleLegend(key, hidden) }
        val legend = @Composable {
            if (polar) ChartShareLegend(geometry.legend, palette, toggle) else ChartLegend(geometry.legend, palette, toggle)
        }
        if (polar && maxWidth >= 400.dp) {
            Row(horizontalArrangement = Arrangement.spacedBy(theme.spacing.group), verticalAlignment = Alignment.CenterVertically) {
                plot(null)
                Box(Modifier.weight(1f)) { legend() }
            }
        } else {
            val withLegend = geometry.legend.isNotEmpty()
            Column(
                if (given != null && withLegend) Modifier.height(given) else Modifier,
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(theme.spacing.inner),
            ) {
                plot(if (given != null && withLegend) Modifier.weight(1f) else null)
                if (withLegend) legend()
            }
        }
    }
}

/**
 * The values under the pointer, as upstream's tooltip shows them: the category, then a line for each
 * series with its colour, its name and its value. One or two series put the value under the name; more
 * put it at the end of the line. Past ten series it shows the first five and how many more there are.
 */
@Composable
private fun ChartTooltip(hit: ChartHit, palette: List<Color>, modifier: Modifier = Modifier) {
    val theme = IntelligentUITheme.current
    val shape = RoundedCornerShape(theme.radii.md)
    val text = theme.typography.caption.copy(lineHeight = 15.sp)
    val name = text.copy(color = theme.colors.muted)
    val value = text.copy(color = theme.colors.ink, fontFeatureSettings = "tnum")
    val rule = @Composable { Box(Modifier.fillMaxWidth().height(1.dp).background(theme.colors.border)) }
    val shown = if (hit.items.size > 10) hit.items.take(5) else hit.items
    val stacked = hit.items.size <= 2
    Column(
        modifier.widthIn(min = 128.dp, max = 240.dp).width(IntrinsicSize.Max)
            .oiuShadow(theme.shadowSm, shape).background(theme.colors.canvas, shape)
            .border(1.dp, theme.colors.border, shape).padding(6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        BasicText(hit.label, style = text.copy(color = theme.colors.ink))
        if (shown.isNotEmpty()) rule()
        shown.forEachIndexed { index, item ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = if (stacked) Alignment.Top else Alignment.CenterVertically) {
                Box(Modifier.padding(top = if (stacked) 2.dp else 0.dp).size(10.dp)
                    .background(palette[item.colorIndex], RoundedCornerShape(2.dp)))
                if (stacked) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        BasicText(item.name, style = name)
                        BasicText(item.value, style = value, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                } else {
                    BasicText(item.name, Modifier.weight(1f), style = name)
                    BasicText(item.value, style = value, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (index < shown.lastIndex) rule()
        }
        if (shown.size < hit.items.size) {
            rule()
            BasicText("${hit.items.size - shown.size} more", style = name)
        }
    }
}

@Composable
private fun ChartLegend(entries: List<ChartLegendEntry>, palette: List<Color>, toggle: (String) -> Unit) {
    val theme = IntelligentUITheme.current
    FlowRow(horizontalArrangement = Arrangement.spacedBy(theme.spacing.inner)) {
        entries.forEach { entry ->
            val color = palette[entry.colorIndex]
            Row(
                Modifier.toggleable(!entry.hidden, role = Role.Checkbox, onValueChange = { toggle(entry.key) })
                    .padding(theme.spacing.tight),
                horizontalArrangement = Arrangement.spacedBy(theme.spacing.tight),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ChartLegendMark(color, entry.hidden)
                BasicText(
                    entry.label,
                    style = theme.typography.caption.copy(color = if (entry.hidden) theme.colors.muted else theme.colors.ink),
                )
            }
        }
    }
}

/** A legend's colour mark: a small rounded square, faded for a series that is turned off. */
@Composable
private fun ChartLegendMark(color: Color, hidden: Boolean) {
    Box(Modifier.size(10.dp).background(if (hidden) color.copy(alpha = 0.3f) else color, RoundedCornerShape(2.dp)))
}

/** The legend of a pie or donut: one row for each slice, its share in a column of its own at the end. */
@Composable
private fun ChartShareLegend(entries: List<ChartLegendEntry>, palette: List<Color>, toggle: (String) -> Unit) {
    val theme = IntelligentUITheme.current
    Column(Modifier.fillMaxWidth()) {
        entries.forEach { entry ->
            val ink = if (entry.hidden) theme.colors.muted else theme.colors.ink
            Row(
                Modifier.fillMaxWidth().heightIn(min = 32.dp)
                    .toggleable(!entry.hidden, role = Role.Checkbox, onValueChange = { toggle(entry.key) })
                    .padding(horizontal = theme.spacing.inner, vertical = theme.spacing.tight),
                horizontalArrangement = Arrangement.spacedBy(theme.spacing.inner),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.width(24.dp), contentAlignment = Alignment.Center) { ChartLegendMark(palette[entry.colorIndex], entry.hidden) }
                BasicText(entry.label, Modifier.weight(1f), style = theme.typography.textSm.copy(color = ink),
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                entry.value?.let { BasicText(it, style = theme.typography.textSm.copy(color = ink), maxLines = 1) }
            }
        }
    }
}

private fun DrawScope.drawCartesian(
    geometry: CartesianGeometry,
    palette: List<Color>,
    grid: Color,
    canvas: Color,
    ink: Color,
    hit: ChartHit?,
    activeCategory: Int?,
) {
    val (width, height) = geometry.plot
    if (width <= 0 || height <= 0) return
    // Grid lines are dashed; the zero line is solid when the axis runs below zero.
    val dashes = PathEffect.dashPathEffect(floatArrayOf(3f, 3f))
    val belowZero = geometry.yScale.minimum < 0
    geometry.yTicks.forEach {
        drawLine(grid, Offset(0f, it.position), Offset(width, it.position), 1f,
            pathEffect = dashes.takeUnless { _ -> belowZero && it.value == 0.0 })
    }
    if (geometry.xScale != null) geometry.xTicks.forEach {
        drawLine(grid, Offset(it.position, 0f), Offset(it.position, height), 1f, pathEffect = dashes)
    }
    val activeTick = activeCategory?.let { geometry.xTicks.getOrNull(it) }
    activeTick?.let {
        if (geometry.bars.isNotEmpty()) {
            // The category under the pointer: a faint band as wide as its bars' band.
            val band = width / geometry.xTicks.size * 0.8f
            drawRoundRect(ink.copy(alpha = 0.04f), Offset(it.position - band / 2, 0f), Size(band, height), CornerRadius(4f))
        } else {
            drawLine(grid, Offset(it.position, 0f), Offset(it.position, height), 1f,
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(4f, 4f)))
        }
    }
    for (bar in geometry.bars) {
        val bounds = bar.bounds
        val color = palette[bar.colorIndex]
        val rect = Rect(bounds.left, bounds.top, bounds.right, bounds.bottom)
        // The outer end of a bar is rounded, by no more than half its width or height.
        val corner = CornerRadius(minOf(4f, rect.width / 2, rect.height / 2))
        when (bar.roundedEnd) {
            0 -> drawRect(color, rect.topLeft, rect.size)
            else -> drawPath(Path().apply {
                addRoundRect(if (bar.roundedEnd > 0) RoundRect(rect, topLeft = corner, topRight = corner)
                    else RoundRect(rect, bottomLeft = corner, bottomRight = corner))
            }, color)
        }
        // Upstream's bars carry a faint light line down their middle, clear of both ends.
        if (rect.height >= 8f && rect.width >= 3f) {
            drawLine(Color.White.copy(alpha = 0.3f), Offset(rect.center.x, rect.top + 6f),
                Offset(rect.center.x, rect.bottom - 6f), 1f, cap = StrokeCap.Round)
        }
    }
    for (curve in geometry.curves) {
        val first = curve.points.firstOrNull() ?: continue
        val path = Path().apply {
            moveTo(first.x, first.y)
            smoothTo(curve.points)
        }
        val color = palette[curve.colorIndex]
        if (curve.baseline.isNotEmpty()) {
            val base = curve.baseline.asReversed()
            val area = Path().apply {
                addPath(path)
                lineTo(base.first().x, base.first().y)
                smoothTo(base)
                close()
            }
            // The fill fades from the series colour at the top of the area to nothing at its foot.
            val bounds = area.getBounds()
            drawPath(area, Brush.verticalGradient(
                0.05f to color.copy(alpha = 0.6f), 0.95f to color.copy(alpha = 0f), startY = bounds.top, endY = bounds.bottom))
        }
        drawPath(path, color, style = Stroke(width = 2f))
        curve.points.singleOrNull()?.let { drawCircle(color, 3f, Offset(it.x, it.y)) }
    }
    // Over every curve: a dot on each at the category under the pointer, ringed in the canvas colour.
    if (activeTick != null) for (curve in geometry.curves) {
        val active = curve.points.firstOrNull { it.x == activeTick.position } ?: continue
        val center = Offset(active.x, active.y)
        drawCircle(canvas, 4f, center)
        drawCircle(grid, 4f, center, style = Stroke(1f))
        drawCircle(palette[curve.colorIndex], 2f, center)
    }
    for (dot in geometry.dots) {
        val center = Offset(dot.position.x, dot.position.y)
        val radius = if (dot.hit == hit) 6f else 4f
        drawCircle(palette[dot.colorIndex], radius, center)
        // A ring in the canvas colour keeps neighbouring dots apart.
        drawCircle(canvas, radius, center, style = Stroke(1.5f))
    }
}

/** Continues the path, which is at the first of [points], through the rest as a smooth curve ([monotoneSlopes]). */
private fun Path.smoothTo(points: List<ChartPoint>) {
    val slopes = monotoneSlopes(points)
    for (i in 1 until points.size) {
        val from = points[i - 1]
        val to = points[i]
        val third = (to.x - from.x) / 3
        cubicTo(from.x + third, from.y + third * slopes[i - 1], to.x - third, to.y - third * slopes[i], to.x, to.y)
    }
}

/** The axis labels of one layout of a chart, measured once: drawing only places them. */
private class ChartAxisLabels(val y: List<TextLayoutResult>, val x: List<TextLayoutResult>)

/**
 * Lays a chart out in a room [width] by [height] (dp), much as upstream's charts do. The y axis is as
 * wide as its widest label. A bar, line or area chart gives each category 72, or more (up to three
 * times that, and half the room) where a label needs it to show whole on up to three lines; categories
 * that do not fit side by side, even at 56 each, make the plot wider than the room, and it scrolls. Every category's label is
 * drawn, wrapped between words and cut short only when it still does not fit.
 */
private fun Density.chartLayout(
    model: ChartData,
    width: Float,
    height: Float,
    hidden: Set<String>,
    measurer: TextMeasurer,
    style: TextStyle,
): ChartLayout {
    if (model.kind.isPolar) return ChartLayout(model.geometry(width, height, hidden), 0f, 0f, 0f, 0f, width, false, null)
    val top = 10f
    val line = style.lineHeight.toPx() / density
    val oneLine = maxOf(line + 13f, 30f)
    val scatter = model.kind == ChartKind.scatter
    // A scatter plot keeps room for the half of a dot that sits on its last value.
    val right = if (scatter) 8f else 0f
    fun wide(text: String): Float = measurer.measure(text, style, maxLines = 1).size.width / density
    fun pixels(dp: Float): Int = (dp * density).toInt().coerceIn(1, 30_000)
    val rough = model.geometry(100f, height - top - oneLine, hidden) as CartesianGeometry
    val left = (ceil(rough.yTicks.maxOfOrNull { wide(it.label) } ?: 0f) + 10f).coerceIn(20f, maxOf(20f, minOf(200f, width / 2)))
    val room = (width - left - right).coerceAtLeast(0f)
    fun yLabels(geometry: CartesianGeometry) = geometry.yTicks.map {
        measurer.measure(it.label, style, maxLines = 1, overflow = TextOverflow.Ellipsis, constraints = Constraints(maxWidth = pixels(left - 4f)))
    }
    if (scatter) {
        val geometry = model.geometry(room, height - top - oneLine, hidden) as CartesianGeometry
        val x = geometry.xTicks.map { measurer.measure(it.label, style, maxLines = 1) }
        return ChartLayout(geometry, left, top, right, oneLine, room, false, ChartAxisLabels(yLabels(geometry), x))
    }
    val count = model.categories.size.coerceAtLeast(1)
    val share = if (model.kind == ChartKind.bar) 0.8f else 1f
    val lines = (((height - top) * 0.5f - 13f) / line).toInt().coerceIn(1, 3)
    val blank = Regex("\\s+")
    /** Whether the label shows whole in [within]: on one line, or wrapped between words into the lines there are. */
    fun fits(label: String, within: Float): Boolean = when {
        wide(label) <= within -> true
        lines <= 1 || label.split(blank).any { wide(it) > within } -> false
        else -> measurer.measure(label, style, constraints = Constraints(maxWidth = pixels(within))).lineCount <= lines
    }
    val base = 72f
    var slot = base
    if (room > base) {
        val most = maxOf(base, minOf(3 * base, room / 2))
        var needed = base * share
        for (label in model.categories.take(200)) {
            if (fits(label, needed) || !fits(label, most * share)) continue
            var low = needed
            var high = minOf(most * share, wide(label))
            repeat(8) {
                val middle = (low + high) / 2
                if (fits(label, middle)) high = middle else low = middle
            }
            needed = high
        }
        if (needed > base * share) {
            val tight = ceil(needed / share)
            val even = room / count
            slot = minOf(most, maxOf(base, if (tight <= even) minOf(tight + 8f, even) else tight + 8f))
        }
    }
    // A narrow room (a phone) squeezes its categories to 56 before it scrolls, unless a label asked for more.
    val scrolls = count * (if (slot == base) 56f else slot) > room + 0.5f
    val content = if (scrolls) count * slot else room
    if (!scrolls) slot = minOf(slot, content / count)
    val pitch = when {
        model.kind == ChartKind.bar || count < 2 -> content / count
        else -> (content - minOf(slot, content)) / (count - 1)
    }
    val x = model.categories.map {
        measurer.measure(it, style.copy(textAlign = TextAlign.Center), maxLines = lines, overflow = TextOverflow.Ellipsis,
            constraints = Constraints(maxWidth = pixels(maxOf(pitch, minOf(slot, content)) * share - 4f)))
    }
    val bottom = maxOf((x.maxOfOrNull { it.lineCount } ?: 1) * line + 13f, 30f)
    val geometry = model.geometry(content, height - top - bottom, hidden, slot) as CartesianGeometry
    return ChartLayout(geometry, left, top, right, bottom, content, scrolls, ChartAxisLabels(yLabels(geometry), x))
}

/** The y axis: each tick's label ends a little before the plot, centred on its grid line. */
private fun DrawScope.drawYLabels(geometry: CartesianGeometry, labels: ChartAxisLabels, top: Float) {
    if (geometry.plot.width <= 0 || geometry.plot.height <= 0) return
    geometry.yTicks.forEachIndexed { index, tick ->
        val label = labels.y.getOrNull(index) ?: return@forEachIndexed
        drawText(label, topLeft = Offset(size.width - label.size.width - 6.dp.toPx(), top + tick.position * density - label.size.height / 2f))
    }
}

/** The x axis: each label centred under its tick, kept inside the plot. */
private fun DrawScope.drawXLabels(geometry: CartesianGeometry, labels: ChartAxisLabels, right: Float) {
    val (width, height) = geometry.plot
    if (width <= 0 || height <= 0) return
    geometry.xTicks.forEachIndexed { index, tick ->
        val label = labels.x.getOrNull(index) ?: return@forEachIndexed
        val x = tick.position * density - label.size.width / 2f
        drawText(label, topLeft = Offset(
            x.coerceIn(0f, (width * density + right - label.size.width).coerceAtLeast(0f)),
            height * density + 4.dp.toPx(),
        ))
    }
}

private fun DrawScope.drawPolar(geometry: PolarGeometry, palette: List<Color>, track: Color, hit: ChartHit?) {
    val (x, y) = geometry.center
    val outer = geometry.outerRadius
    val inner = geometry.innerRadius
    val band = geometry.bandRadius
    for (sector in geometry.sectors) {
        val active = hit == sector.hit
        val center = Offset(x + if (active) sector.hoverOffset.x else 0f, y + if (active) sector.hoverOffset.y else 0f)
        val (cx, cy) = center
        val color = palette[sector.colorIndex].let { if (hit == null || active) it else it.copy(alpha = 0.55f) }
        // A pie paints the whole sector in its colour. A donut paints it muted, and its colour on the outer band only.
        val bandStroke = Stroke(outer - band)
        if (sector.outerArc.sweepDegrees >= 360f) {
            when {
                inner == 0f -> drawCircle(color, outer, center)
                band == 0f -> drawCircle(color, (outer + inner) / 2, center, style = Stroke(outer - inner))
                else -> {
                    drawCircle(track, (band + inner) / 2, center, style = Stroke(band - inner))
                    drawCircle(color, (outer + band) / 2, center, style = bandStroke)
                }
            }
        } else {
            val path = Path().apply {
                arcTo(Rect(cx - outer, cy - outer, cx + outer, cy + outer), sector.outerArc.startDegrees,
                    sector.outerArc.sweepDegrees, forceMoveTo = true)
                val end = sector.innerArc.start + sector.innerArc.sweep
                lineTo(cx + (sin(end) * inner).toFloat(), cy - (cos(end) * inner).toFloat())
                if (sector.innerArc.sweep > 0) {
                    arcTo(Rect(cx - inner, cy - inner, cx + inner, cy + inner),
                        sector.innerArc.startDegrees + sector.innerArc.sweepDegrees,
                        -sector.innerArc.sweepDegrees, forceMoveTo = false)
                }
                close()
            }
            if (band == 0f) drawPath(path, color) else {
                drawPath(path, track)
                clipPath(path) { drawCircle(color, (outer + band) / 2, center, style = bandStroke) }
            }
        }
    }
}

/** A set of series names as a list, which every platform's saved state can hold. */
private val HiddenSeriesSaver = listSaver<Set<String>, String>(save = { it.toList() }, restore = { it.toSet() })

/**
 * A plot that scrolls fades out over [SCROLL_FADE] at each edge that has more behind it, so a line
 * that runs off the edge reads as going on, not as cut. The fade grows with the first pixels scrolled.
 */
private fun Modifier.scrollEdgeFade(scroll: ScrollState, enabled: Boolean): Modifier =
    if (!enabled) this else this
        .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
        .drawWithContent {
            drawContent()
            val fade = SCROLL_FADE.toPx().coerceAtMost(size.width / 2)
            if (fade <= 0f) return@drawWithContent
            val start = scroll.value.toFloat().coerceAtMost(fade) / fade
            val end = (scroll.maxValue - scroll.value).toFloat().coerceIn(0f, fade) / fade
            fun edge(from: Float, to: Float, strength: Float) {
                if (strength <= 0f) return
                val left = minOf(from, to)
                drawRect(
                    Brush.horizontalGradient(listOf(Color.Black.copy(alpha = 1f - strength), Color.Black), startX = from, endX = to),
                    topLeft = Offset(left, 0f), size = Size(fade, size.height), blendMode = BlendMode.DstIn,
                )
            }
            edge(0f, fade, start)
            edge(size.width, size.width - fade, end)
        }

private val SCROLL_FADE = 24.dp

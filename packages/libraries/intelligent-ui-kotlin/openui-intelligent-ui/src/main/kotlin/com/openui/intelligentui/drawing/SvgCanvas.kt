package com.openui.intelligentui.drawing

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.constrainWidth
import androidx.compose.ui.unit.sp
import com.openui.intelligentui.IntelligentTheme
import com.openui.intelligentui.IntelligentUITheme
import com.openui.intelligentui.MAX_LENGTH
import com.openui.intelligentui.OIUColor
import com.openui.intelligentui.OIULength
import com.openui.intelligentui.ResolvedLength
import com.openui.intelligentui.drawing.model.SvgAffine
import com.openui.intelligentui.drawing.model.SvgPoint
import com.openui.intelligentui.drawing.model.SvgScene
import com.openui.intelligentui.drawing.model.SvgShape
import com.openui.intelligentui.drawing.model.trimSvgAttribute
import com.openui.intelligentui.fg
import com.openui.intelligentui.resolve
import kotlin.math.roundToInt

@Composable
internal fun SvgCanvas(
    scene: SvgScene,
    modifier: Modifier = Modifier,
    label: String? = null,
    width: OIULength? = null,
    height: OIULength? = null,
) {
    val theme = IntelligentUITheme.current
    val measurer = rememberTextMeasurer()
    val items = remember(scene, theme, measurer) {
        scene.shapes.mapNotNull { it.prepare(theme, measurer) }
    }
    val name = label?.trimSvgAttribute().orEmpty()
    val accessibility = if (name.isEmpty()) Modifier else Modifier.semantics {
        contentDescription = name
        role = Role.Image
    }
    val resolvedWidth = width.resolve()
    val resolvedHeight = height.resolve()
    val cap = scene.viewBox.defaultMaxWidth.takeIf { width == null }
    val ratio = scene.viewBox.heightRatio

    // The canvas spans the offered width so drawings can overflow their centered viewport.
    Canvas(modifier.then(accessibility).layout { measurable, constraints ->
        val container = if (constraints.hasBoundedWidth) constraints.maxWidth else {
            val preferred = (resolvedWidth as? ResolvedLength.Fixed)?.dp?.value?.toDouble() ?: cap ?: 300.0
            constraints.constrainWidth((preferred.coerceAtMost(MAX_LENGTH.value.toDouble()) * density).roundToInt())
        }
        val viewport = drawingWidth(container.toDouble(), density, resolvedWidth, cap)
        // CSS percentage height needs a definite containing height. In a column it is auto.
        val desiredHeight = (resolvedHeight as? ResolvedLength.Fixed)?.dp?.toPx()?.toDouble()
            ?: ratio?.let { viewport * it } ?: 150.0 * density
        val measuredHeight = desiredHeight.coerceIn(constraints.minHeight.toDouble(), constraints.maxHeight.toDouble())
        val fixed = Constraints.fitPrioritizingWidth(
            minWidth = container, maxWidth = container,
            minHeight = measuredHeight.roundToInt(), maxHeight = measuredHeight.roundToInt(),
        )
        val canvas = measurable.measure(fixed)
        layout(canvas.width, canvas.height) { canvas.place(0, 0) }
    }) {
        val viewport = drawingWidth(size.width.toDouble(), density, resolvedWidth, cap)
        val fit = scene.viewBox.fit(viewport, size.height.toDouble()) ?: return@Canvas
        val unit = if (scene.viewBox.box == null) density.toDouble() else fit.scale
        val view = SvgAffine(
            a = unit, d = unit,
            e = (size.width - viewport) / 2 + fit.offsetX, f = fit.offsetY,
        )
        items.forEach { it.draw(this, view) }
    }
}

private fun drawingWidth(container: Double, density: Float, width: ResolvedLength?, cap: Double?): Double =
    when (width) {
        is ResolvedLength.Fixed -> minOf(container, width.dp.value.toDouble() * density)
        is ResolvedLength.Fraction -> container * width.fraction.coerceIn(0f, 1f)
        ResolvedLength.Auto, null -> minOf(container, (cap ?: Double.POSITIVE_INFINITY) * density)
    }

private fun interface SvgDrawing {
    fun draw(scope: DrawScope, transform: SvgAffine)
}

private fun SvgShape.prepare(theme: IntelligentTheme, measurer: TextMeasurer): SvgDrawing? =
    when (this) {
        is SvgShape.Group -> {
            val children = shapes.mapNotNull { it.prepare(theme, measurer) }
            SvgDrawing { scope, view ->
                val matrix = transform?.let { view * it } ?: view
                scope.composite(opacity) { children.forEach { it.draw(scope, matrix) } }
            }
        }
        is SvgShape.Leaf -> prepareLeaf(theme, measurer)
    }

private fun SvgShape.Leaf.prepareLeaf(
    theme: IntelligentTheme,
    measurer: TextMeasurer,
): SvgDrawing? {
    val fill = paint.fill?.let { theme.fg(OIUColor.Value(it)) ?: Color.Black }
    val stroke = paint.stroke?.let { theme.fg(OIUColor.Value(it)) }
    val width = paint.strokeWidth.coordinate()
    val draw: DrawScope.() -> Unit = if (this is SvgShape.Text) {
        if (size <= 0 || text.isEmpty() || fill == null) return null
        val layout = measurer.measure(
            text, TextStyle(fontSize = size.sp, fontWeight = FontWeight(weight)),
            softWrap = false, density = Density(1f),
        )
        val advance = layout.getLineRight(0) - layout.getLineLeft(0)
        val origin = Offset((x - advance * anchor.advanceFraction).coordinate(), y.coordinate() - layout.firstBaseline)
        val drawLabel: DrawScope.() -> Unit = { drawText(layout, color = fill, topLeft = origin) }
        drawLabel
    } else {
        if (fill == null && (stroke == null || width <= 0f)) return null
        val path = geometry() ?: return null
        val outline = Stroke(width, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val drawPath: DrawScope.() -> Unit = {
            if (fill != null) drawPath(path, fill)
            if (stroke != null && width > 0f) drawPath(path, stroke, style = outline)
        }
        drawPath
    }
    return SvgDrawing { scope, view ->
        val matrix = view.toMatrix() ?: return@SvgDrawing
        scope.composite(paint.opacity) {
            withTransform({ transform(matrix) }, draw)
        }
    }
}

private inline fun DrawScope.composite(opacity: Double, draw: DrawScope.() -> Unit) {
    if (opacity <= 0) return
    if (opacity >= 1) {
        draw()
        return
    }
    val canvas = drawContext.canvas
    canvas.saveLayer(Rect(Offset.Zero, size), Paint().apply { alpha = opacity.toFloat() })
    try {
        draw()
    } finally {
        canvas.restore()
    }
}

private fun SvgAffine.toMatrix(): Matrix? {
    if (toSvgValues().any { !it.toFloat().isFinite() }) return null
    return Matrix().apply {
        this[0, 0] = a.toFloat()
        this[0, 1] = b.toFloat()
        this[1, 0] = c.toFloat()
        this[1, 1] = d.toFloat()
        this[3, 0] = e.toFloat()
        this[3, 1] = f.toFloat()
    }
}

private fun SvgShape.Leaf.geometry(): Path? = when (this) {
    is SvgShape.Circle -> oval(cx, cy, r, r)
    is SvgShape.Ellipse -> oval(cx, cy, rx, ry)
    is SvgShape.Rect -> Path().apply {
        val bounds = Rect(x.coordinate(), y.coordinate(), (x + width).coordinate(), (y + height).coordinate())
        addRoundRect(RoundRect(bounds, CornerRadius(rx.coordinate(), ry.coordinate())))
    }
    is SvgShape.Line -> Path().apply {
        moveTo(start.x.coordinate(), start.y.coordinate())
        lineTo(end.x.coordinate(), end.y.coordinate())
    }
    is SvgShape.Path -> PathParser().parsePathString(d).toPath()
    is SvgShape.Polyline -> points.toPath(closed = false)
    is SvgShape.Polygon -> points.toPath(closed = true)
    is SvgShape.Text -> null
}

private fun oval(cx: Double, cy: Double, rx: Double, ry: Double): Path = Path().apply {
    addOval(Rect((cx - rx).coordinate(), (cy - ry).coordinate(), (cx + rx).coordinate(), (cy + ry).coordinate()))
}

private fun List<SvgPoint>.toPath(closed: Boolean): Path = Path().apply {
    val first = first()
    moveTo(first.x.coordinate(), first.y.coordinate())
    for (index in 1 until this@toPath.size) {
        val point = this@toPath[index]
        lineTo(point.x.coordinate(), point.y.coordinate())
    }
    if (closed) close()
}

// Leave headroom for the float arithmetic in the graphics backend.
private fun Double.coordinate(): Float = coerceIn(-1e15, 1e15).toFloat()

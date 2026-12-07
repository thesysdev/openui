package com.openui.intelligentui.drawing.model

/**
 * An immutable drawing in paint order. Use [SvgScene.parse] with the shapes built by [SvgShapes].
 * Draw using [SvgViewBox.fit], with overflow visible as space permits.
 */
internal class SvgScene private constructor(val viewBox: SvgViewBox, val shapes: List<SvgShape>) {
    companion object {
        const val STANDALONE_WIDTH = 160.0

        /**
         * Takes the drawable prefix within the scene budget, counting groups and their children.
         * Null shapes represent dropped or empty geometry.
         */
        fun parse(viewBox: String?, shapes: Iterable<SvgShape?>): SvgScene {
            val accepted = mutableListOf<SvgShape>()
            var remaining = SvgLimits.MAX_SHAPES
            for (shape in shapes) {
                if (remaining == 0) break
                if (shape == null) continue
                remaining--
                if (shape is SvgShape.Group) {
                    val children = shape.shapes.take(remaining)
                    accepted.add(SvgShape.Group(children, shape.transform, shape.opacity))
                    remaining -= children.size
                } else {
                    accepted.add(shape)
                }
            }
            return SvgScene(parseSvgViewBox(viewBox), svgSnapshot(accepted))
        }

        /** Wraps a standalone shape or group in the hundred grid. Measure at [STANDALONE_WIDTH]. */
        fun standalone(shape: SvgShape?): SvgScene = parse(null, listOf(shape))
    }
}

/** Wire paint props supplied to a shape builder. */
internal data class SvgPaintProps(
    val fill: String? = null,
    val stroke: String? = null,
    val strokeWidth: Double? = null,
    val opacity: Double? = null,
)

/**
 * Resolved SVG paint. Null paint skips that operation. [CURRENT_COLOR] requests the drawing's ink.
 * Other strings are the original model values. Use round caps and joins, skip width zero, and apply
 * opacity to fill and stroke as one layer. Opacity defaults to 1.
 */
internal data class SvgPaint(
    val fill: String?,
    val stroke: String?,
    val strokeWidth: Double,
    val opacity: Double,
) {
    companion object {
        const val CURRENT_COLOR = "currentColor"
    }
}

/** Multiplier for the measured text advance to subtract from the label's x coordinate. */
internal enum class SvgTextAnchor(val advanceFraction: Double) {
    Start(0.0), Middle(0.5), End(1.0),
}

/** Geometry in viewBox units, ready to draw. Builders in [SvgShapes] apply wire defaults. */
internal sealed interface SvgShape {
    sealed interface Leaf : SvgShape {
        val paint: SvgPaint
    }

    data class Circle(val cx: Double, val cy: Double, val r: Double, override val paint: SvgPaint) : Leaf
    data class Ellipse(
        val cx: Double, val cy: Double, val rx: Double, val ry: Double, override val paint: SvgPaint,
    ) : Leaf
    data class Rect(
        val x: Double, val y: Double, val width: Double, val height: Double,
        val rx: Double, val ry: Double, override val paint: SvgPaint,
    ) : Leaf
    data class Line(val start: SvgPoint, val end: SvgPoint, override val paint: SvgPaint) : Leaf

    /** Pass [d] to androidx.compose.ui.graphics.vector.PathParser. */
    data class Path(val d: String, override val paint: SvgPaint) : Leaf

    /** Draw as an open path. Fill, when supplied, follows SVG's implicit closing edge. */
    class Polyline(points: List<SvgPoint>, override val paint: SvgPaint) : Leaf {
        val points: List<SvgPoint> = svgSnapshot(points)
    }

    /** Close the path after its last point. */
    class Polygon(points: List<SvgPoint>, override val paint: SvgPaint) : Leaf {
        val points: List<SvgPoint> = svgSnapshot(points)
    }

    /** The baseline sits at [y]. [weight] is the numeric font weight. */
    data class Text(
        val text: String, val x: Double, val y: Double, val size: Double, val weight: Int,
        val anchor: SvgTextAnchor, override val paint: SvgPaint,
    ) : Leaf

    /**
     * Apply [transform] to the whole group and composite its children together at [opacity].
     * [Leaf] enforces the [SvgLimits.MAX_GROUP_DEPTH] group depth from G's schema.
     */
    class Group(shapes: List<Leaf>, val transform: SvgAffine?, val opacity: Double) : SvgShape {
        val shapes: List<Leaf> = svgSnapshot(shapes)
    }
}

/** Converts typed SVG props to drawing geometry without resolving colours. */
internal object SvgShapes {
    /** A circle with a positive radius, or null for empty geometry. */
    fun circle(cx: Double, cy: Double, r: Double, paint: SvgPaintProps = SvgPaintProps()): SvgShape.Circle? {
        val radius = extent(r)
        if (radius == 0.0) return null
        return SvgShape.Circle(coordinate(cx), coordinate(cy), radius, resolvePaint(paint, filled = true))
    }

    /** An ellipse whose two radii are positive, or null for empty geometry. */
    fun ellipse(
        cx: Double, cy: Double, rx: Double, ry: Double, paint: SvgPaintProps = SvgPaintProps(),
    ): SvgShape.Ellipse? {
        val xRadius = extent(rx)
        val yRadius = extent(ry)
        if (xRadius == 0.0 || yRadius == 0.0) return null
        return SvgShape.Ellipse(coordinate(cx), coordinate(cy), xRadius, yRadius, resolvePaint(paint, filled = true))
    }

    /** A rectangle with corner radii clamped to half the corresponding side. */
    fun rect(
        x: Double, y: Double, width: Double, height: Double, rx: Double? = null,
        paint: SvgPaintProps = SvgPaintProps(),
    ): SvgShape.Rect? {
        val w = extent(width)
        val h = extent(height)
        if (w == 0.0 || h == 0.0) return null
        val corner = extent(rx)
        return SvgShape.Rect(
            coordinate(x), coordinate(y), w, h, minOf(corner, w / 2), minOf(corner, h / 2),
            resolvePaint(paint, filled = true),
        )
    }

    /** A line between the endpoints. The default stroke uses drawing ink at width 2. */
    fun line(
        x1: Double, y1: Double, x2: Double, y2: Double,
        stroke: String? = null, strokeWidth: Double? = null, opacity: Double? = null,
    ): SvgShape.Line = SvgShape.Line(
        SvgPoint(coordinate(x1), coordinate(y1)), SvgPoint(coordinate(x2), coordinate(y2)),
        resolvePaint(SvgPaintProps(stroke = stroke, strokeWidth = strokeWidth, opacity = opacity), filled = false),
    )

    /** A path with Compose-ready data, or null when the data cannot be drawn. */
    fun path(d: String, paint: SvgPaintProps = SvgPaintProps()): SvgShape.Path? =
        parseSvgPathData(d)?.let { SvgShape.Path(it, resolvePaint(paint, filled = paint.fill != null)) }

    /** An open path from the complete pairs in [points]. */
    fun polyline(points: String, paint: SvgPaintProps = SvgPaintProps()): SvgShape.Polyline? =
        parseSvgPoints(points).takeIf { it.isNotEmpty() }?.let {
            SvgShape.Polyline(it, resolvePaint(paint, filled = false))
        }

    /** A closed path from the complete pairs in [points]. */
    fun polygon(points: String, paint: SvgPaintProps = SvgPaintProps()): SvgShape.Polygon? =
        parseSvgPoints(points).takeIf { it.isNotEmpty() }?.let {
            SvgShape.Polygon(it, resolvePaint(paint, filled = true))
        }

    /** A baseline-positioned label. Pass the wire anchor and weight words. Size zero draws nothing. */
    fun text(
        text: String, x: Double, y: Double, size: Double? = null, fill: String? = null,
        anchor: String? = null, weight: String? = null,
    ): SvgShape.Text {
        val fontSize = svgFinite(size)?.takeIf { it >= 0 } ?: 12.0
        val alignment = when (anchor) {
            "middle" -> SvgTextAnchor.Middle
            "end" -> SvgTextAnchor.End
            else -> SvgTextAnchor.Start
        }
        val fontWeight = when (weight) {
            "semibold" -> 640
            "medium" -> 560
            else -> 440
        }
        val color = allowedColor(fill) ?: SvgPaint.CURRENT_COLOR
        return SvgShape.Text(
            text.replace(textWhitespace, " ").trim(' '), coordinate(x), coordinate(y),
            minOf(fontSize, SvgLimits.MAX_FONT_SIZE), fontWeight, alignment,
            SvgPaint(color.takeUnless(::isNone), null, 1.0, 1.0),
        )
    }

    /** A group of leaf shapes, as defined by G's schema. A missing transform means identity. */
    fun group(
        shapes: Iterable<SvgShape.Leaf?>, transform: String? = null, opacity: Double? = null,
    ): SvgShape.Group = SvgShape.Group(
        shapes.asSequence().filterNotNull().take(SvgLimits.MAX_SHAPES - 1).toList(),
        parseSvgTransform(transform), parseSvgOpacity(opacity) ?: 1.0,
    )

    private fun coordinate(value: Double?): Double = svgFinite(value) ?: 0.0

    private fun extent(value: Double?): Double = coordinate(value).coerceAtLeast(0.0)

    private val textWhitespace = Regex("[ \t\n\r\u000c]+")
}

private fun resolvePaint(props: SvgPaintProps, filled: Boolean): SvgPaint {
    val fill = if (props.fill == null && filled && props.stroke == null) SvgPaint.CURRENT_COLOR else props.fill
    val stroke = if (props.stroke == null && !filled) SvgPaint.CURRENT_COLOR else props.stroke
    val width = svgFinite(props.strokeWidth) ?: if (filled) 1.0 else 2.0
    return SvgPaint(
        allowedColor(fill)?.takeUnless(::isNone),
        allowedColor(stroke)?.takeUnless(::isNone),
        if (width < 0) 1.0 else width,
        parseSvgOpacity(props.opacity) ?: 1.0,
    )
}

private fun isNone(value: String): Boolean = value.trimSvgAttribute().equals("none", ignoreCase = true)

private val unsafePaint = Regex(
    """(url|image|image-set|cross-fade|element|expression|paint|var|attr|env)[\s\p{Z}\uFEFF]*\(|@import|[\\;{}<>]""",
    RegexOption.IGNORE_CASE,
)
private val objectPrototypeNames = setOf(
    "__proto__", "constructor", "toString", "toLocaleString", "valueOf", "hasOwnProperty",
    "isPrototypeOf", "propertyIsEnumerable", "__defineGetter__", "__defineSetter__",
    "__lookupGetter__", "__lookupSetter__",
)

private fun allowedColor(value: String?): String? = value?.takeIf {
    val trimmed = it.trimSvgAttribute()
    trimmed.isNotEmpty() && trimmed !in objectPrototypeNames && !unsafePaint.containsMatchIn(trimmed)
}

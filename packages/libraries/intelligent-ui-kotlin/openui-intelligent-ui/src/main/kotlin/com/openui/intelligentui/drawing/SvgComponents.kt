package com.openui.intelligentui.drawing

import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.intelligentui.OIUColor
import com.openui.intelligentui.OIULength
import com.openui.intelligentui.drawing.model.SvgPaintProps
import com.openui.intelligentui.drawing.model.SvgScene
import com.openui.intelligentui.drawing.model.SvgShape
import com.openui.intelligentui.drawing.model.SvgShapes
import com.openui.intelligentui.text

public sealed interface SvgChild {
    @JvmInline public value class Shape(public val v: SvgLeaf) : SvgChild
    @JvmInline public value class Group(public val v: OIUGComponent) : SvgChild
}

public sealed interface SvgLeaf {
    @JvmInline public value class Circle(public val v: OIUCircleComponent) : SvgLeaf
    @JvmInline public value class Ellipse(public val v: OIUEllipseComponent) : SvgLeaf
    @JvmInline public value class Rect(public val v: OIURectComponent) : SvgLeaf
    @JvmInline public value class Line(public val v: OIULineComponent) : SvgLeaf
    @JvmInline public value class Path(public val v: OIUPathComponent) : SvgLeaf
    @JvmInline public value class Polyline(public val v: OIUPolylineComponent) : SvgLeaf
    @JvmInline public value class Polygon(public val v: OIUPolygonComponent) : SvgLeaf
    @JvmInline public value class SvgText(public val v: OIUSvgTextComponent) : SvgLeaf
}

public enum class SvgAnchor { start, middle, end }
public enum class SvgWeight { normal, medium, semibold }

/** A drawing for steps, parts, mechanisms, diagrams and layouts. Scales to its width; its shapes take expressions, so state can move them. label says in a few words what it shows, for screen readers: always give one. */
@OpenUIName("Svg")
@OpenUIComponent
@Composable
public fun OIUSvg(
    children: List<SvgChild>,
    viewBox: String,
    modifier: Modifier = Modifier,
    label: String? = null,
    width: OIULength? = null,
    height: OIULength? = null,
) {
    // Typed handles keep their identity when a prop changes. Track the reads that build the scene.
    val scene = remember(children, viewBox) {
        derivedStateOf {
            val shapes = children.asSequence().map { child ->
                when (child) {
                    is SvgChild.Shape -> child.v.shape()
                    is SvgChild.Group -> child.v.let { group(it.children, it.transform, it.opacity) }
                }
            }
            SvgScene.parse(viewBox, shapes.asIterable())
        }
    }.value
    SvgCanvas(scene, modifier, label, width, height)
}

/** Group; transform like "rotate(30 50 50)" or "translate(10 0)"; one with the wrong number of arguments is dropped. */
@OpenUIName("G")
@OpenUIComponent
@Composable
public fun OIUG(
    children: List<SvgLeaf>,
    modifier: Modifier = Modifier,
    transform: String? = null,
    opacity: Double? = null,
) {
    val scene = remember(children, transform, opacity) {
        derivedStateOf { SvgScene.standalone(group(children, transform, opacity)) }
    }.value
    SvgCanvas(scene, modifier, width = OIULength.Px(SvgScene.STANDALONE_WIDTH))
}

private fun group(children: List<SvgLeaf>, transform: String?, opacity: Double?): SvgShape.Group =
    SvgShapes.group(children.asSequence().map { it.shape() }.asIterable(), transform, opacity)

private fun SvgLeaf.shape(): SvgShape.Leaf? = when (this) {
    is SvgLeaf.Circle -> v.run { SvgShapes.circle(cx, cy, r, SvgPaintProps(fill?.text, stroke?.text, strokeWidth, opacity)) }
    is SvgLeaf.Ellipse -> v.run { SvgShapes.ellipse(cx, cy, rx, ry, SvgPaintProps(fill?.text, stroke?.text, strokeWidth, opacity)) }
    is SvgLeaf.Rect -> v.run { SvgShapes.rect(x, y, width, height, rx, SvgPaintProps(fill?.text, stroke?.text, strokeWidth, opacity)) }
    is SvgLeaf.Line -> v.run { SvgShapes.line(x1, y1, x2, y2, stroke?.text, strokeWidth, opacity) }
    is SvgLeaf.Path -> v.run { SvgShapes.path(d, SvgPaintProps(fill?.text, stroke?.text, strokeWidth, opacity)) }
    is SvgLeaf.Polyline -> v.run { SvgShapes.polyline(points, SvgPaintProps(fill?.text, stroke?.text, strokeWidth, opacity)) }
    is SvgLeaf.Polygon -> v.run { SvgShapes.polygon(points, SvgPaintProps(fill?.text, stroke?.text, strokeWidth, opacity)) }
    is SvgLeaf.SvgText -> v.run { SvgShapes.text(text, x, y, size, fill?.text, anchor?.name, weight?.name) }
}

/** fill defaults to the text color; with only a stroke it stays unfilled. */
@OpenUIName("Circle")
@OpenUIComponent
@Composable
public fun OIUCircle(
    cx: Double,
    cy: Double,
    r: Double,
    modifier: Modifier = Modifier,
    fill: OIUColor? = null,
    stroke: OIUColor? = null,
    strokeWidth: Double? = null,
    opacity: Double? = null,
) {
    val scene = remember(cx, cy, r, fill, stroke, strokeWidth, opacity) {
        SvgScene.standalone(SvgShapes.circle(cx, cy, r, SvgPaintProps(fill?.text, stroke?.text, strokeWidth, opacity)))
    }
    SvgCanvas(scene, modifier, width = OIULength.Px(SvgScene.STANDALONE_WIDTH))
}

/** fill defaults to the text color; with only a stroke it stays unfilled. */
@OpenUIName("Ellipse")
@OpenUIComponent
@Composable
public fun OIUEllipse(
    cx: Double,
    cy: Double,
    rx: Double,
    ry: Double,
    modifier: Modifier = Modifier,
    fill: OIUColor? = null,
    stroke: OIUColor? = null,
    strokeWidth: Double? = null,
    opacity: Double? = null,
) {
    val scene = remember(cx, cy, rx, ry, fill, stroke, strokeWidth, opacity) {
        SvgScene.standalone(SvgShapes.ellipse(cx, cy, rx, ry, SvgPaintProps(fill?.text, stroke?.text, strokeWidth, opacity)))
    }
    SvgCanvas(scene, modifier, width = OIULength.Px(SvgScene.STANDALONE_WIDTH))
}

/** rx rounds the corners; fill defaults to the text color, and with only a stroke it stays unfilled. */
@OpenUIName("Rect")
@OpenUIComponent
@Composable
public fun OIURect(
    x: Double,
    y: Double,
    width: Double,
    height: Double,
    modifier: Modifier = Modifier,
    fill: OIUColor? = null,
    stroke: OIUColor? = null,
    strokeWidth: Double? = null,
    opacity: Double? = null,
    rx: Double? = null,
) {
    val scene = remember(x, y, width, height, fill, stroke, strokeWidth, opacity, rx) {
        SvgScene.standalone(SvgShapes.rect(x, y, width, height, rx, SvgPaintProps(fill?.text, stroke?.text, strokeWidth, opacity)))
    }
    SvgCanvas(scene, modifier, width = OIULength.Px(SvgScene.STANDALONE_WIDTH))
}

/** Stroked in the text color, 2 wide, unless stroke and strokeWidth are set. */
@OpenUIName("Line")
@OpenUIComponent
@Composable
public fun OIULine(
    x1: Double,
    y1: Double,
    x2: Double,
    y2: Double,
    modifier: Modifier = Modifier,
    stroke: OIUColor? = null,
    strokeWidth: Double? = null,
    opacity: Double? = null,
) {
    val scene = remember(x1, y1, x2, y2, stroke, strokeWidth, opacity) {
        SvgScene.standalone(SvgShapes.line(x1, y1, x2, y2, stroke?.text, strokeWidth, opacity))
    }
    SvgCanvas(scene, modifier, width = OIULength.Px(SvgScene.STANDALONE_WIDTH))
}

/** d is SVG path data only (M, L, C, A, Z...), else nothing draws; unfilled unless fill is set. */
@OpenUIName("Path")
@OpenUIComponent
@Composable
public fun OIUPath(
    d: String,
    modifier: Modifier = Modifier,
    fill: OIUColor? = null,
    stroke: OIUColor? = null,
    strokeWidth: Double? = null,
    opacity: Double? = null,
) {
    val scene = remember(d, fill, stroke, strokeWidth, opacity) {
        SvgScene.standalone(SvgShapes.path(d, SvgPaintProps(fill?.text, stroke?.text, strokeWidth, opacity)))
    }
    SvgCanvas(scene, modifier, width = OIULength.Px(SvgScene.STANDALONE_WIDTH))
}

/** points like "0,0 10,5 20,0". */
@OpenUIName("Polyline")
@OpenUIComponent
@Composable
public fun OIUPolyline(
    points: String,
    modifier: Modifier = Modifier,
    fill: OIUColor? = null,
    stroke: OIUColor? = null,
    strokeWidth: Double? = null,
    opacity: Double? = null,
) {
    val scene = remember(points, fill, stroke, strokeWidth, opacity) {
        SvgScene.standalone(SvgShapes.polyline(points, SvgPaintProps(fill?.text, stroke?.text, strokeWidth, opacity)))
    }
    SvgCanvas(scene, modifier, width = OIULength.Px(SvgScene.STANDALONE_WIDTH))
}

/** Closed shape; points like "0,0 10,5 20,0". fill defaults to the text color; with only a stroke it stays unfilled. */
@OpenUIName("Polygon")
@OpenUIComponent
@Composable
public fun OIUPolygon(
    points: String,
    modifier: Modifier = Modifier,
    fill: OIUColor? = null,
    stroke: OIUColor? = null,
    strokeWidth: Double? = null,
    opacity: Double? = null,
) {
    val scene = remember(points, fill, stroke, strokeWidth, opacity) {
        SvgScene.standalone(SvgShapes.polygon(points, SvgPaintProps(fill?.text, stroke?.text, strokeWidth, opacity)))
    }
    SvgCanvas(scene, modifier, width = OIULength.Px(SvgScene.STANDALONE_WIDTH))
}

/** A text label at x, y; anchor sets which end sits on x. */
@OpenUIName("SvgText")
@OpenUIComponent
@Composable
public fun OIUSvgText(
    text: String,
    x: Double,
    y: Double,
    modifier: Modifier = Modifier,
    size: Double? = null,
    fill: OIUColor? = null,
    anchor: SvgAnchor? = null,
    weight: SvgWeight? = null,
) {
    val scene = remember(text, x, y, size, fill, anchor, weight) {
        SvgScene.standalone(SvgShapes.text(text, x, y, size, fill?.text, anchor?.name, weight?.name))
    }
    SvgCanvas(scene, modifier, width = OIULength.Px(SvgScene.STANDALONE_WIDTH))
}

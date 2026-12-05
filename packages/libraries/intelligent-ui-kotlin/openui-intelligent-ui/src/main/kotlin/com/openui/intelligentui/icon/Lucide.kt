// The Lucide artwork upstream's components/Icon draws (lucide-react 0.562.0 through react-components'
// IconWrapper): the bundled catalog (resources .../lucide/catalog.json, see THIRD_PARTY.md), upstream's
// name matching, and the artwork read into Compose paths. Model input selects artwork by name but never
// supplies SVG; only the primitives present in the catalog are read.
package com.openui.intelligentui

import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import kotlin.math.min

/**
 * A Lucide icon by [name], stroked in [tint] in a [size] square (Lucide's 24-unit artwork at upstream's
 * 1.8 stroke). The name is matched as upstream matches it: "map-pin", "MapPin", "map_pin" and "map pin"
 * are the same icon, aliases ("home") and reordered words ("pin-map") resolve, a longer name falls back
 * to its longest known prefix, and a name nothing matches draws upstream's fallback, `circle-dot` (use
 * [lucideHas] to tell). A blank name draws nothing. The square is laid out either way, as upstream's
 * span keeps its room.
 *
 * Without [contentDescription] the icon is decorative (no semantics); with one it is an image with that label.
 */
@Composable
internal fun LucideIcon(
    name: String,
    size: Dp,
    tint: Color,
    modifier: Modifier = Modifier,
    contentDescription: String? = null,
    strokeWidth: Float = 1.8f,
) {
    val artwork = remember(name) { Lucide.artwork(name) }
    val labelled = if (contentDescription == null) Modifier else Modifier.semantics {
        this.contentDescription = contentDescription
        role = Role.Image
    }
    Canvas(modifier.then(labelled).size(size)) {
        val shapes = artwork?.shapes ?: return@Canvas
        val scale = min(this.size.width, this.size.height) / 24f
        val stroke = Stroke(width = strokeWidth, cap = StrokeCap.Round, join = StrokeJoin.Round)
        translate((this.size.width - 24f * scale) / 2, (this.size.height - 24f * scale) / 2) {
            scale(scale, pivot = Offset.Zero) {
                for (shape in shapes) {
                    if (shape.filled) drawPath(shape.path, tint)
                    drawPath(shape.path, tint, style = stroke)
                }
            }
        }
    }
}

/** Whether [name] names a Lucide icon (exactly or as upstream matches names), rather than falling back to `circle-dot`. */
internal fun lucideHas(name: String): Boolean = Lucide.catalog?.match(name, fallback = false) != null

/** One shape of an icon's artwork, in its 24-unit coordinates. */
@Immutable
internal class LucideShape(val path: Path, val filled: Boolean)

/** An icon's artwork: its shapes in drawing order. */
@Immutable
internal class LucideArtwork(val key: String, val shapes: List<LucideShape>)

internal object Lucide {
    /** The bundled catalog, read once on first use; null if the resource is missing or unreadable. */
    val catalog: Catalog? by lazy { load() }

    /** The canonical icon (catalog key, e.g. "MapPin") a name draws, with upstream's fallback; null for a blank name. */
    fun canonicalName(name: String): String? = catalog?.match(name, fallback = true)

    /** Artwork already read into paths, by catalog key: an icon shown many times is read once. */
    private val parsed = ConcurrentHashMap<String, LucideArtwork>()

    /** The parsed artwork [name] draws, or null for a blank name. */
    fun artwork(name: String): LucideArtwork? {
        val catalog = catalog ?: return null
        val key = catalog.match(name, fallback = true) ?: return null
        parsed[key]?.let { return it }
        val shapes = catalog.artwork[key]?.let(::readShapes) ?: return null
        return parsed.getOrPut(key) { LucideArtwork(key, shapes) }
    }

    private val warming = AtomicBoolean(false)

    /**
     * Reads the catalog on a background thread, once. The library calls it when it is first used, so
     * the first icon of a message does not read 470 KB of JSON on the main thread. An icon drawn
     * before it finishes waits for it ([catalog] is a synchronized lazy), as it did before.
     */
    fun warm() {
        if (warming.compareAndSet(false, true)) thread(isDaemon = true, name = "openui-lucide-catalog") { catalog }
    }

    /** The bundled licence text. */
    fun license(): String? = resource("LICENSE.txt")

    private fun resource(file: String): String? =
        Lucide::class.java.getResourceAsStream("/com/openui/intelligentui/lucide/$file")?.use { it.readBytes().toString(Charsets.UTF_8) }

    private fun load(): Catalog? {
        val json = resource("catalog.json") ?: return null
        val root = runCatching { OpenUIValue.fromJson(json) }.getOrNull() as? OpenUIObject ?: return null
        fun table(key: String): Map<String, String> {
            val obj = root[key] as? OpenUIObject ?: return emptyMap()
            return obj.keys.mapNotNull { k -> obj[k]?.stringOrNull()?.let { k to it } }.toMap()
        }
        return Catalog(table("artwork"), table("names"), table("permutations"))
    }

    /**
     * The catalog: [artwork] maps a canonical name ("MapPin") to its SVG children, [names] every wire
     * name and alias ("map-pin", "home") to a canonical name, [permutations] the sorted words of a
     * wire name to the canonical name that wins them.
     */
    class Catalog(val artwork: Map<String, String>, val names: Map<String, String>, val permutations: Map<String, String>) {
        private val longest = names.keys.maxOfOrNull { it.length } ?: 0

        private fun exact(name: String): String? {
            // Every key is ASCII: a longer name cannot match.
            if (name.length > longest) return null
            return names[name] ?: permutations[name.split('-').sorted().joinToString("-")]
        }

        /**
         * Upstream's lookup: the exact name, then its kebab-case spellings, then the longest matching
         * prefix, else (with [fallback]) `circle-dot`. Null for a blank name.
         */
        fun match(name: String, fallback: Boolean): String? {
            exact(name)?.let { return it }
            val trimmed = JsWhitespace.trim(name)
            if (trimmed.isEmpty()) return null
            // Runs of `_` and whitespace become one hyphen.
            val separated = buildString {
                var inSeparator = false
                for (ch in trimmed) {
                    if (ch == '_' || JsWhitespace.isWhitespace(ch.code)) {
                        if (!inSeparator) append('-')
                        inSeparator = true
                    } else {
                        append(ch)
                        inSeparator = false
                    }
                }
            }
            val base = separated
                .replace(UPPER_RUN, "$1-$2")
                .replace(LOWER_UPPER, "$1-$2")
                .replace(LETTER_DIGIT, "$1-$2")
                .lowercase()
            for (candidate in listOf(
                base,
                base.replace(DIGIT_DIGIT, "$1-"),
                base.replace(DIGIT_X_DIGIT, "$1x$2"),
                base.replace(DIGIT_X_DIGIT, "$1-x-$2"),
            )) exact(candidate)?.let { return it }
            // Only prefixes as long as a key can be; keep the following separator so the longest is tried.
            var prefix = base.take(longest + 1)
            while (true) {
                val cut = prefix.lastIndexOf('-')
                if (cut < 0) break
                prefix = prefix.substring(0, cut)
                exact(prefix)?.let { return it }
            }
            return if (fallback) names["circle-dot"] else null
        }

        private companion object {
            val UPPER_RUN = Regex("(?<![A-Z])([A-Z]+)([A-Z][a-z])")
            val LOWER_UPPER = Regex("([a-z0-9])([A-Z])")
            val LETTER_DIGIT = Regex("([A-Za-z])([0-9])")
            val DIGIT_DIGIT = Regex("([0-9])(?=[0-9])")
            val DIGIT_X_DIGIT = Regex("([0-9])x-([0-9])")
        }
    }

    // ---- Artwork ----

    private val ELEMENT = Regex("""\s*<([a-z]+)((?:\s+[a-z0-9-]+="[^"]*")*)\s*/>""")
    private val ATTRIBUTE = Regex("""([a-z0-9-]+)="([^"]*)"""")
    private val NUMBERS = Regex("""[\s,]+""")

    /** The shapes of one icon's SVG children; null when anything is not a primitive this reader knows. */
    fun readShapes(markup: String): List<LucideShape>? {
        val shapes = ArrayList<LucideShape>()
        var at = 0
        while (at < markup.length) {
            if (markup.substring(at).isBlank()) break
            val m = ELEMENT.matchAt(markup, at) ?: return null
            at = m.range.last + 1
            val attributes = ATTRIBUTE.findAll(m.groupValues[2]).associate { it.groupValues[1] to it.groupValues[2] }
            val path = shapePath(m.groupValues[1], attributes) ?: return null
            shapes.add(LucideShape(path, filled = attributes["fill"] == "currentColor"))
        }
        return shapes.takeIf { it.isNotEmpty() }
    }

    private fun shapePath(tag: String, a: Map<String, String>): Path? {
        fun n(key: String): Float? = a[key]?.toFloatOrNull()?.takeIf { it.isFinite() }
        return when (tag) {
            "path" -> a["d"]?.let { d -> runCatching { PathParser().parsePathString(d).toPath() }.getOrNull() }
            "line" -> Path().apply {
                moveTo(n("x1") ?: return null, n("y1") ?: return null)
                lineTo(n("x2") ?: return null, n("y2") ?: return null)
            }
            "circle", "ellipse" -> {
                val cx = n("cx") ?: return null
                val cy = n("cy") ?: return null
                val rx = n(if (tag == "circle") "r" else "rx") ?: return null
                val ry = n(if (tag == "circle") "r" else "ry") ?: return null
                Path().apply { addOval(Rect(cx - rx, cy - ry, cx + rx, cy + ry)) }
            }
            "rect" -> {
                val rect = Rect(n("x") ?: 0f, n("y") ?: 0f, (n("x") ?: 0f) + (n("width") ?: return null), (n("y") ?: 0f) + (n("height") ?: return null))
                val cx = min(n("rx") ?: n("ry") ?: 0f, rect.width / 2)
                val cy = min(n("ry") ?: n("rx") ?: 0f, rect.height / 2)
                Path().apply { addRoundRect(RoundRect(rect, CornerRadius(cx, cy))) }
            }
            "polygon", "polyline" -> {
                val values = a["points"]?.trim()?.split(NUMBERS)?.map { it.toFloatOrNull() ?: return null } ?: return null
                if (values.size < 2 || values.size % 2 != 0) return null
                Path().apply {
                    moveTo(values[0], values[1])
                    for (i in 2 until values.size step 2) lineTo(values[i], values[i + 1])
                    if (tag == "polygon") close()
                }
            }
            else -> null
        }
    }
}

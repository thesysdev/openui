// Colors. Upstream's lib/functions/colors.ts. The hex reading here is the function's own
// (`/^#?([\da-f]{3}|[\da-f]{6})$/i` on the trimmed text), not the components' colour parsing (CSS
// colours and theme tokens): upstream keeps the two apart too.
package com.openui.intelligentui.functions

import com.openui.annotations.OpenUIFunction

/** The hex color a fraction t of the way from one hex color to another, e.g. @MixColor("#ffffff", "#0285ff", 0.5) for a heatmap or a tint */
@OpenUIFunction
internal fun mixColor(from: String, to: String, t: Double): String {
    val a = hexChannels(from)
    val b = hexChannels(to)
    val k = minOf(1.0, maxOf(0.0, t))
    return a.zip(b).joinToString("", prefix = "#") { (v, w) ->
        jsRound(v + (w - v) * k).toInt().toString(16).padStart(2, '0')
    }
}

/** The three channels of a 3- or 6-digit hex colour (a 3-digit colour's digits doubled); a throw naming [color] as written for anything else. */
private fun hexChannels(color: String): List<Double> {
    val digits = color.jsTrim().removePrefix("#")
    // Only ASCII hex digits: Character.digit would also take full-width and other scripts' digits.
    val hex = digits.takeIf { (it.length == 3 || it.length == 6) && it.all { c -> c in '0'..'9' || c in 'a'..'f' || c in 'A'..'F' } }
        ?: throw FunctionError("not a hex color: $color")
    val six = if (hex.length == 3) hex.flatMap { listOf(it, it) }.joinToString("") else hex
    return six.chunked(2).map { it.toInt(16).toDouble() }
}

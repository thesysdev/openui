// The prop types the components share, as upstream's lib/schemas.ts declares them. A named type
// prints under its name in the prompt and sits once in the spec's `$defs` (lang-core `tagSchemaId`):
// `Node`, `Color`, `Length`, `Radius`, `Rules`. The Kotlin names carry the OIU prefix so they never
// shadow Compose's (`Color`, `Row`, `Text`).
package com.openui.intelligentui

import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIRules
import com.openui.lang.OpenUIValue

/** Any component, or a list of them (from @Each). Printed as `Node`; draw it with [OIUNodes]. */
@OpenUIName("Node")
public sealed interface OIUNode {
    /** The value as the model wrote it: a component, a text or number, or a nested list. */
    @JvmInline public value class Any(public val v: OpenUIValue) : OIUNode
}

/** A text or components (upstream's `slot`). Printed as `string | Node[]`. */
public sealed interface OIUSlot {
    @JvmInline public value class Text(public val v: String) : OIUSlot
    @JvmInline public value class Nodes(public val v: List<OIUNode>) : OIUSlot
}

/** A token ("ink", "muted", "info", "chart1", ...) or a CSS color. Printed as `Color`. */
@OpenUIName("Color")
public sealed interface OIUColor {
    @JvmInline public value class Value(public val v: String) : OIUColor
}

/** A px number or a CSS length such as "50%". Printed as `Length`. */
@OpenUIName("Length")
public sealed interface OIULength {
    @JvmInline public value class Px(public val v: Double) : OIULength
    @JvmInline public value class Css(public val v: String) : OIULength
}

/** The radius words of `Radius`. */
public enum class OIURadiusWord { sm, md, lg, xl, full }

/** A radius word or px. Printed as `Radius`. */
@OpenUIName("Radius")
public sealed interface OIURadius {
    @JvmInline public value class Word(public val v: OIURadiusWord) : OIURadius
    @JvmInline public value class Px(public val v: Double) : OIURadius
}

/** A field's validation inside a Form. Printed as `Rules`. */
@OpenUIName("Rules")
public typealias OIURules = OpenUIRules

/** Cross-axis alignment of a layout. */
public enum class OIUAlign { start, center, end, stretch }

/** Main-axis distribution of a layout. */
public enum class OIUJustify { start, center, end, between }

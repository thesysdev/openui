// The option lists of Select, SegmentedControl and RadioGroup: upstream's `option` (lib/schemas.ts)
// and `choice` (lib/controls.ts) as the model writes them, and one [OIUOptionItem] per option as the
// controls draw them (upstream's `optionList` / `choiceList` over `toOption`).
//
// Both types print inline, unnamed, as upstream's do. An option is a text (a number or boolean reads
// as its text, the runtime's union rule) or an object with a string value and label. Upstream's
// `toOption` also takes an object with only a label, or a number for its value; the typed union drops
// such an option (the same decision as the Swift port).
package com.openui.intelligentui

import androidx.compose.runtime.Immutable

/** Select's and SegmentedControl's option, upstream's `option`: `string | {value: string, label: string}`. */
public sealed interface OIUOption {
    @JvmInline public value class Text(public val v: String) : OIUOption

    public data class Item(public val value: String, public val label: String) : OIUOption
}

/** RadioGroup's option, upstream's `choice`: `string | {value: string, label: string, description?: string}`. */
public sealed interface OIUChoice {
    @JvmInline public value class Text(public val v: String) : OIUChoice

    public data class Item(public val value: String, public val label: String, public val description: String? = null) : OIUChoice
}

/** One option as a control draws it: a value, a label and, for RadioGroup, a description. */
@Immutable
internal data class OIUOptionItem(val value: String, val label: String, val description: String? = null)

internal val OIUOption.item: OIUOptionItem
    get() = when (this) {
        is OIUOption.Text -> OIUOptionItem(v, v)
        is OIUOption.Item -> OIUOptionItem(value, label)
    }

internal val OIUChoice.item: OIUOptionItem
    get() = when (this) {
        is OIUChoice.Text -> OIUOptionItem(v, v)
        // An empty description draws no second line, as upstream's `o.description ? ... : null`.
        is OIUChoice.Item -> OIUOptionItem(value, label, description?.takeIf { it.isNotEmpty() })
    }

/** Upstream's `optionList`: Select's and SegmentedControl's options as drawn. */
@JvmName("optionItems")
internal fun List<OIUOption>.items(): List<OIUOptionItem> = map { it.item }

/** Upstream's `choiceList`: RadioGroup's options as drawn. */
@JvmName("choiceItems")
internal fun List<OIUChoice>.items(): List<OIUOptionItem> = map { it.item }

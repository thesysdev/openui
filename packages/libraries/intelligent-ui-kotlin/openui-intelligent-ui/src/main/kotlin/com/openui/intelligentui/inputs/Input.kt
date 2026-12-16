// Input: upstream's lib/Input over react-components' large Input in the kit's Field: a one-line text
// field in the field look, under its label (with the required mark in a Form) and over its error. A
// number field keeps what is typed ("1." or "-") as a draft until it parses, stores the number, and
// null when emptied; leaving the field ends the draft and checks the field's rules (upstream's onBlur).
package com.openui.intelligentui

import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIBinding
import com.openui.lang.OpenUIValue
import com.openui.compose.openUIDisplayText
import com.openui.compose.rememberOpenUIField

public enum class OIUInputType { text, number }

/** Input's value: `string | number`. */
public sealed interface OIUInputValue {
    @JvmInline public value class Text(public val v: String) : OIUInputValue

    @JvmInline public value class Number(public val v: Double) : OIUInputValue
}

/** Text or number field; a number field stores numbers, and null when emptied. */
@OpenUIName("Input")
@OpenUIComponent
@Composable
public fun OIUInput(
    value: OpenUIBinding<OIUInputValue>,
    modifier: Modifier = Modifier,
    label: String? = null,
    type: OIUInputType? = null,
    placeholder: String? = null,
    rules: OIURules? = null,
) {
    val name = rememberOIUFieldName(label)
    val field = rememberOpenUIField(name, value, rules)
    val numeric = type == OIUInputType.number
    // A number field shows what is typed ("1." or "-") until it parses.
    var draft by rememberSaveable { mutableStateOf<String?>(null) }
    // The field is 192dp wide unless its container stretches it; straight in a Form it fills the form.
    // With a label or an error it is the column around the box that takes the width; a bare box takes it itself.
    val sized = if (LocalOIUFormField.current) modifier.fillMaxWidth() else modifier.width(OIUFieldBoxDefaults.Width)
    val bare = label.isNullOrEmpty() && field.error.isNullOrEmpty()
    OIUField(label, sized, required = rules.marksRequired(), error = field.error) {
        OIUTextFieldBox(
            modifier = if (bare) sized else Modifier,
            value = draft ?: field.value.text,
            onValueChange = { text ->
                if (!numeric) {
                    field.value = OIUInputValue.Text(text)
                } else {
                    draft = text
                    when (val next = InputNumber.parse(text)) {
                        // GAP: an emptied number field stores null, as upstream. The runtime's field cannot hold
                        // null for a required binding (a union case cannot be nullable), so the binding's own
                        // clear() does it: a `$variable` (the usual value) then holds null. For a literal value
                        // it writes null under the prop's name, not the field's, and the field keeps its number.
                        InputNumber.Empty -> value.clear()
                        is InputNumber.Parsed -> field.value = OIUInputValue.Number(next.v)
                        InputNumber.Invalid -> Unit
                    }
                }
            },
            placeholder = placeholder,
            label = label,
            enabled = field.enabled,
            error = field.error,
            numeric = numeric,
            onFocusChanged = { focused ->
                if (!focused) draft = null
                field.focusChanged(focused)
            },
        )
    }
}

/** `String(field.value ?? "")`: a number as JavaScript prints it. */
internal val OIUInputValue.text: String
    get() = when (this) {
        is OIUInputValue.Text -> v
        is OIUInputValue.Number -> openUIDisplayText(OpenUIValue.of(v), 64)
    }

/**
 * What a number field stores for its text (upstream: `Number(text.replace(/,/g, ""))`): nothing when
 * blank, a finite number, or nothing yet while the text does not parse (the draft stays).
 */
internal sealed interface InputNumber {
    data object Empty : InputNumber
    data object Invalid : InputNumber
    data class Parsed(val v: Double) : InputNumber

    companion object {
        fun parse(text: String): InputNumber {
            if (JsWhitespace.trim(text).isEmpty()) return Empty
            val n = jsNumber(text.replace(",", ""))
            return if (n.isFinite()) Parsed(n) else Invalid
        }
    }
}

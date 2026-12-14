// TextArea: upstream's lib/TextArea over react-components' TextArea in the kit's Field, in the field
// look: a text field `rows` lines tall (2 to 20, 3 by default) that scrolls inside. Leaving it checks
// the field's rules (upstream's onBlur).
package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIBinding
import com.openui.compose.rememberOpenUIField
import kotlin.math.floor

/** Multi-line text field; rows is 2 to 20 (default 3). */
@OpenUIName("TextArea")
@OpenUIComponent
@Composable
public fun OIUTextArea(
    value: OpenUIBinding<String>,
    modifier: Modifier = Modifier,
    label: String? = null,
    placeholder: String? = null,
    rows: Double? = null,
    rules: OIURules? = null,
) {
    val name = rememberOIUFieldName(label)
    val field = rememberOpenUIField(name, value, rules)
    OIUField(label, modifier, required = rules.marksRequired(), error = field.error) {
        OIUTextFieldBox(
            value = field.value,
            onValueChange = { field.value = it },
            placeholder = placeholder,
            label = label,
            enabled = field.enabled,
            error = field.error,
            lines = textAreaLines(rows),
            onFocusChanged = field::focusChanged,
        )
    }
}

/** `Math.min(20, Math.max(2, Math.round(rows ?? 3)))`; 3 for a count that is not finite. */
internal fun textAreaLines(rows: Double?): Int {
    val count = rows ?: 3.0
    // JavaScript's Math.round rounds halves up (-2.5 to -2).
    return if (count.isFinite()) floor(count + 0.5).coerceIn(2.0, 20.0).toInt() else 3
}

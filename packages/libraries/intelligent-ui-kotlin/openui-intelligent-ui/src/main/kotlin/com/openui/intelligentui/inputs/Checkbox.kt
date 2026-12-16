// Checkbox: upstream's lib/Checkbox over components/Checkbox (react-components' CheckBoxItem with the
// kit's look, checkbox.styles.ts): a 17dp box (3dp radius, a muted border; checked, ink with the
// react-components tick in onInk) 9dp before its label (16/24), at least 28dp tall. With lineThrough
// a checked label is struck through and muted. A press anywhere on the row toggles it. Its field
// error sits 6dp under it.
package com.openui.intelligentui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIBinding
import com.openui.compose.rememberOpenUIField

/** lineThrough strikes the label when checked, for to-do lists. rules takes only required. */
@OpenUIName("Checkbox")
@OpenUIComponent
@Composable
public fun OIUCheckbox(
    checked: OpenUIBinding<Boolean>,
    label: String,
    modifier: Modifier = Modifier,
    lineThrough: Boolean? = null,
    rules: OIURules? = null,
) {
    val name = rememberOIUFieldName(label)
    // GAP: upstream validates `checked || ""`, so `required` fails an unticked box. The runtime's field
    // validates the stored value itself and counts false as a value (react-lang's rule), with no public
    // way to hand it another: here `required` fails only a box never ticked nor given a value.
    val field = rememberOpenUIField(name, checked, rules)
    val isChecked = field.value
    val done = lineThrough == true && isChecked
    val colors = IntelligentUITheme.colors
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            Modifier
                .heightIn(min = 28.dp)
                .toggleable(
                    value = isChecked,
                    interactionSource = null,
                    indication = rememberOIUPressIndication(RoundedCornerShape(4.dp), wash = false),
                    enabled = field.enabled,
                    role = Role.Checkbox,
                ) { field.value = it },
            horizontalArrangement = Arrangement.spacedBy(9.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CheckboxBox(isChecked, ink = colors.ink, border = if (isChecked) colors.ink else colors.muted, tick = colors.onInk)
            BasicText(
                label,
                style = oiuFieldTextStyle().copy(
                    color = if (done) colors.muted else colors.ink,
                    textDecoration = if (done) TextDecoration.LineThrough else null,
                ),
            )
        }
        OIUFieldError(field.error)
    }
}

/** The box: its border, and when checked the ink fill with the 10 by 8 tick (`M9 1L3.5 6.5L1 4`, 1.5 wide). */
@Composable
private fun CheckboxBox(checked: Boolean, ink: Color, border: Color, tick: Color) {
    val shape = RoundedCornerShape(3.dp)
    Canvas(
        Modifier
            .size(17.dp)
            .then(if (checked) Modifier.background(ink, shape) else Modifier)
            .border(1.dp, border, shape),
    ) {
        if (!checked) return@Canvas
        val unit = 1.dp.toPx()
        val left = (size.width - 10 * unit) / 2
        val top = (size.height - 8 * unit) / 2
        val path = Path().apply {
            moveTo(left + 9 * unit, top + 1 * unit)
            lineTo(left + 3.5f * unit, top + 6.5f * unit)
            lineTo(left + 1 * unit, top + 4 * unit)
        }
        drawPath(path, tick, style = Stroke(width = 1.5f * unit, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

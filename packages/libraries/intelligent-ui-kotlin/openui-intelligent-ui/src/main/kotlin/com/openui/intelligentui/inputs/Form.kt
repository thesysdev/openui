// Form: upstream's lib/Form over components/Form (form.styles.ts). The runtime's OpenUIForm (react's
// FormValidationContext and FormNameContext providers) around a column of the children 24dp apart
// (the field gap), whose closing action (a last Button, or a last Row holding one) sits 40dp under
// the fields (the action gap). The fields inside keep their values in the form and register their
// rules; a send inside (a Button) validates them first and carries the form's values.
package com.openui.intelligentui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasurePolicy
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.LocalOpenUIFormName
import com.openui.compose.LocalOpenUIStatementId
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIElement
import com.openui.compose.OpenUIForm

/** Groups fields; their values go with any @ToAssistant inside, once every field's rules pass. */
@OpenUIName("Form")
@OpenUIComponent
@Composable
public fun OIUForm(children: List<OIUNode>, modifier: Modifier = Modifier) {
    val spacing = IntelligentUITheme.spacing
    // Upstream names the form by its statement, else react's useId: an inline Form gets a name of its
    // own (two inline Forms in one message must not share their fields), made from its place in the
    // message, so the state kept under it is found again after a rotation, a restored process, a cold
    // start from saved state and the message streamed again (see LocalOIUPlace).
    val name = LocalOpenUIStatementId.current?.takeIf { it.isNotEmpty() } ?: "form-${LocalOIUPlace.current}"
    val closing = remember(children) { children.endsInAction() }
    val policy = remember(spacing.fieldGap, spacing.actionGap, closing) {
        FormMeasurePolicy(spacing.fieldGap, if (closing) spacing.actionGap - spacing.fieldGap else 0.dp)
    }
    OpenUIForm(name) {
        Layout(content = { CompositionLocalProvider(LocalOIUFormField provides true) { OIUNodes(children) } }, modifier = modifier.fillMaxWidth(), measurePolicy = policy)
    }
}

/**
 * Whether a field shows the required mark: its rules require it and it sits in a form (upstream's
 * `useFieldRules(...).required`, true only inside a form's validation context).
 */
@Composable
@ReadOnlyComposable
internal fun OIURules?.marksRequired(): Boolean = this?.required == true && LocalOpenUIFormName.current != null

/** Whether the form's last child is its closing action: a Button, or a Row with a Button directly in it. */
private fun List<OIUNode>.endsInAction(): Boolean {
    val last = flattened().lastOrNull() ?: return false
    return when (last.typeName) {
        "Button" -> true
        "Row" -> {
            val items = (last.value as? OpenUIElement)?.props?.get("children") as? OpenUIArray
            items?.items?.any { (it as? OpenUIElement)?.typeName == "Button" } == true
        }
        else -> false
    }
}

/**
 * A column: the children [gap] apart, the last one [lastExtra] further down, each as wide as it wants
 * up to the form's width (a field fills it). A Column's arrangement cannot add the extra space to its
 * own height, so the form measures itself.
 */
private class FormMeasurePolicy(private val gap: Dp, private val lastExtra: Dp) : MeasurePolicy {
    override fun MeasureScope.measure(measurables: List<Measurable>, constraints: Constraints): MeasureResult {
        val child = constraints.copy(minWidth = 0, minHeight = 0, maxHeight = Constraints.Infinity)
        val placeables = measurables.map { it.measure(child) }
        val gapPx = gap.roundToPx()
        val extraPx = lastExtra.roundToPx()
        val ys = IntArray(placeables.size)
        var y = 0
        placeables.forEachIndexed { i, p ->
            if (i > 0) y += gapPx + if (i == placeables.lastIndex) extraPx else 0
            ys[i] = y
            y += p.height
        }
        val width = maxOf(constraints.minWidth, placeables.maxOfOrNull { it.width } ?: 0).coerceAtMost(constraints.maxWidth)
        return layout(width, y.coerceIn(constraints.minHeight, constraints.maxHeight)) {
            placeables.forEachIndexed { i, p -> p.placeRelative(0, ys[i]) }
        }
    }

    override fun equals(other: Any?): Boolean = other is FormMeasurePolicy && other.gap == gap && other.lastExtra == lastExtra
    override fun hashCode(): Int = gap.hashCode() * 31 + lastExtra.hashCode()
}

package com.openui.intelligentui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.compose.LocalOpenUIStatementId

/**
 * The state key of a control: its statement name, else its label, else a name made from its place in
 * the message (see [LocalOIUPlace]), so the value kept under it is found again after a rotation, a
 * scroll out of a lazy list and back, a restored process, a cold start from saved state and the
 * message streamed again.
 * A statement name is unique in a program; a label is not, so two inline fields with one label
 * in one Form share a key, as they do upstream.
 */
@Composable
internal fun rememberOIUFieldName(label: String?): String {
    return LocalOpenUIStatementId.current?.takeIf { it.isNotEmpty() } ?: label?.takeIf { it.isNotEmpty() } ?: "field-${LocalOIUPlace.current}"
}

/** Wraps a control in its label and error, or draws it bare when it has neither. */
@Composable
internal fun OIUField(
    label: String?,
    modifier: Modifier = Modifier,
    required: Boolean = false,
    error: String? = null,
    content: @Composable () -> Unit,
) {
    if (label.isNullOrEmpty() && error.isNullOrEmpty()) {
        content()
        return
    }
    val theme = IntelligentUITheme.current
    Column(modifier, verticalArrangement = Arrangement.spacedBy(theme.spacing.inner)) {
        if (!label.isNullOrEmpty()) {
            // The required mark follows the label in its own colour, as upstream's does.
            BasicText(if (required) "$label*" else label, style = oiuFieldLabelStyle())
        }
        content()
        OIUFieldError(error)
    }
}

/** A field's label (field.styles.ts `label`): 14/1.4 at weight 560, in ink. Timer's label takes it too. */
@Composable
@ReadOnlyComposable
internal fun oiuFieldLabelStyle(): TextStyle {
    val theme = IntelligentUITheme.current
    return theme.typography.body.copy(fontSize = 14.sp, lineHeight = (14 * 1.4).sp, fontWeight = FontWeight(560), letterSpacing = 0.sp, color = theme.colors.ink)
}

/** A field's validation error, under the field. Draws nothing without one. */
@Composable
internal fun OIUFieldError(error: String?, modifier: Modifier = Modifier) {
    if (error.isNullOrEmpty()) return
    val theme = IntelligentUITheme.current
    Row(
        modifier.semantics(mergeDescendants = true) {
            liveRegion = LiveRegionMode.Polite
            error(error)
        },
        horizontalArrangement = Arrangement.spacedBy(theme.spacing.tight),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        LucideIcon("circle-alert", size = 14.dp, tint = theme.colors.danger)
        BasicText(error, style = theme.typography.textSm.copy(color = theme.colors.danger))
    }
}

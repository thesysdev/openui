package com.openui.example.orders

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.intelligentui.IntelligentUITheme

/** The input at the bottom of the chat: a text area in Intelligent UI's field look, and Send. */
@Composable
internal fun Composer(enabled: Boolean, onSend: (String) -> Unit) {
    var draft by rememberSaveable { mutableStateOf("") }
    Column(Modifier.background(MaterialTheme.colorScheme.background)) {
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        Row(
            Modifier.fillMaxWidth().navigationBarsPadding().imePadding().padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            FieldTextArea(
                draft,
                { draft = it },
                placeholder = "Ask about your orders",
                modifier = Modifier.weight(1f).testTag("input"),
            )
            Button(
                onClick = { onSend(draft); draft = "" },
                enabled = enabled && draft.isNotBlank(),
                modifier = Modifier.heightIn(min = 40.dp),
            ) { Text("Send") }
        }
    }
}

/**
 * A text area that looks like Intelligent UI's TextArea and Input, drawn from its public theme: a 2%
 * ink fill and a 12% ink border in the md radius; on focus a 30% border and a soft 6% ring rather
 * than a solid outline. Grows from one line to [maxLines], then scrolls.
 */
@Composable
private fun FieldTextArea(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    maxLines: Int = 4,
) {
    val theme = IntelligentUITheme.current
    val ink = theme.colors.ink
    fun ink(fraction: Float) = ink.copy(alpha = ink.alpha * fraction)
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val radius = theme.radii.md
    val shape = RoundedCornerShape(radius)
    // Intelligent UI's field text: 16/24 at weight 440.
    val style = theme.typography.body.copy(color = ink, fontSize = 16.sp, lineHeight = 24.sp, fontWeight = FontWeight(440))
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier,
        textStyle = style,
        minLines = 1,
        maxLines = maxLines,
        interactionSource = interaction,
        cursorBrush = SolidColor(ink),
        decorationBox = { inner ->
            Box(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 40.dp)
                    .drawBehind {
                        // The focus ring: 2.5dp just outside the border.
                        if (focused) {
                            val w = 2.5.dp.toPx()
                            drawRoundRect(
                                ink(0.06f), Offset(-w / 2, -w / 2), Size(size.width + w, size.height + w),
                                CornerRadius(radius.toPx() + w / 2), style = Stroke(w),
                            )
                        }
                    }
                    .background(ink(0.02f), shape)
                    .border(1.dp, if (focused) ink(0.30f) else ink(0.12f), shape)
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                if (value.isEmpty()) Text(placeholder, style = style.copy(color = ink(0.6f)))
                inner()
            }
        },
    )
}

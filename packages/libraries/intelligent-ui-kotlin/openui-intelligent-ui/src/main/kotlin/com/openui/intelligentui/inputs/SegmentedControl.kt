package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIBinding
import com.openui.compose.rememberOpenUIField

/** 2 to 4 short choices in a row. */
@OpenUIName("SegmentedControl")
@OpenUIComponent
@Composable
public fun OIUSegmentedControl(
    value: OpenUIBinding<String>,
    options: List<OIUOption>,
    modifier: Modifier = Modifier,
    block: Boolean? = null,
) {
    val field = rememberOpenUIField(rememberOIUFieldName(null), value)
    val theme = IntelligentUITheme.current
    val colors = theme.colors
    val pill = RoundedCornerShape(theme.radii.full)
    val width = if (block == true) Modifier.fillMaxWidth() else Modifier.horizontalScroll(rememberScrollState())
    Row(
        modifier.then(width).background(colors.surface, pill).padding(3.dp).selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        val items = remember(options) { options.map { it.item } }
        items.forEach { item ->
            val selected = item.value == field.value
            val source = remember { MutableInteractionSource() }
            val hovered = source.oiuPressState().hovered
            val raised = if (selected) Modifier.oiuShadow(theme.shadowSm, pill)
                .background(if (theme.isDark) colors.surfaceStrong else colors.canvas, pill)
                .border(1.dp, colors.border, pill) else Modifier
            BasicText(
                item.label,
                (if (block == true) Modifier.weight(1f) else Modifier).then(raised)
                    .selectable(selected, source, rememberOIUPressIndication(pill, wash = false),
                        enabled = field.enabled, role = Role.RadioButton, onClick = { field.value = item.value })
                    .padding(horizontal = 11.dp, vertical = 6.dp),
                style = theme.typography.textSm.copy(
                    color = if (selected || hovered) colors.ink else colors.muted,
                    fontSize = 13.sp, lineHeight = 18.sp,
                    fontWeight = if (selected) FontWeight(560) else FontWeight.Normal,
                    textAlign = TextAlign.Center,
                ),
                maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

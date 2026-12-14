// RadioGroup: upstream's lib/RadioGroup over components/RadioGroup (radioGroup.styles.ts). One group,
// three renderings, under one label (with the required mark in a Form) and one error:
//   list  - react-components' RadioItem: a 17dp ring (muted; chosen, ink with an ink dot) 9dp before
//           its label (16, line height 22) and muted description (14/21), 2dp apart;
//   pills - capsules at least 42dp tall (9 by 16 padding, a hairline border, 15/22), wrapping 8dp
//           apart; the chosen one is ink with onInk text;
//   cards - react-components' OptionCards: a grid of cards at least 200dp wide, 8dp apart (14 by 16
//           padding, the xl radius, a border); the chosen card has a 2dp ink ring on the pressed wash;
//           the title 15/22 at 560 and the description 14/21 muted.
// A pick writes the value (and clears the field's error); the form validates it on send.
package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIBinding
import com.openui.compose.rememberOpenUIField

public enum class OIURadioGroupVariant { list, pills, cards }

/** pills for short choices; cards for choices that need a description line. */
@OpenUIName("RadioGroup")
@OpenUIComponent
@Composable
public fun OIURadioGroup(
    value: OpenUIBinding<String>,
    options: List<OIUChoice>,
    modifier: Modifier = Modifier,
    label: String? = null,
    variant: OIURadioGroupVariant? = null,
    rules: OIURules? = null,
) {
    val name = rememberOIUFieldName(label)
    val field = rememberOpenUIField(name, value, rules)
    val items = remember(options) { options.items() }
    val chosen = field.value
    val enabled = field.enabled
    val pick: (String) -> Unit = { field.value = it }
    OIUField(label, modifier, required = rules.marksRequired(), error = field.error) {
        val group = Modifier
            .selectableGroup()
            .then(if (!label.isNullOrEmpty()) Modifier.semantics { contentDescription = label } else Modifier)
        when (variant ?: OIURadioGroupVariant.list) {
            OIURadioGroupVariant.list -> RadioList(items, chosen, enabled, pick, group)
            OIURadioGroupVariant.pills -> RadioPills(items, chosen, enabled, pick, group)
            OIURadioGroupVariant.cards -> RadioCards(items, chosen, enabled, pick, group)
        }
    }
}

/** One option's press: a radio button the library's way (focus ring in [shape], no wash). */
@Composable
private fun Modifier.option(selected: Boolean, enabled: Boolean, shape: Shape, interaction: MutableInteractionSource?, onClick: () -> Unit): Modifier =
    selectable(
        selected = selected,
        interactionSource = interaction,
        indication = rememberOIUPressIndication(shape, wash = false),
        enabled = enabled,
        role = Role.RadioButton,
        onClick = onClick,
    )

@Composable
private fun RadioList(items: List<OIUOptionItem>, chosen: String, enabled: Boolean, pick: (String) -> Unit, modifier: Modifier) {
    val theme = IntelligentUITheme.current
    val colors = theme.colors
    val labelStyle = oiuFieldTextStyle().copy(color = colors.ink, lineHeight = 22.sp)
    val descriptionStyle = theme.typography.textSm.copy(color = colors.muted, lineHeight = 21.sp)
    Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        items.forEach { item ->
            val selected = item.value == chosen
            val described = item.description != null
            Row(
                Modifier
                    .heightIn(min = 28.dp)
                    .option(selected, enabled, RoundedCornerShape(4.dp), null) { pick(item.value) },
                horizontalArrangement = Arrangement.spacedBy(9.dp),
                verticalAlignment = if (described) Alignment.Top else Alignment.CenterVertically,
            ) {
                RadioRing(selected, if (described) Modifier.padding(top = 2.5.dp) else Modifier)
                Column {
                    BasicText(item.label, style = labelStyle)
                    item.description?.let { BasicText(it, style = descriptionStyle) }
                }
            }
        }
    }
}

/** The ring: muted, or ink around an ink dot when chosen. */
@Composable
private fun RadioRing(selected: Boolean, modifier: Modifier = Modifier) {
    val colors = IntelligentUITheme.colors
    Box(
        modifier.size(17.dp).border(1.dp, if (selected) colors.ink else colors.muted, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        if (selected) Box(Modifier.size(9.dp).background(colors.ink, CircleShape))
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RadioPills(items: List<OIUOptionItem>, chosen: String, enabled: Boolean, pick: (String) -> Unit, modifier: Modifier) {
    val theme = IntelligentUITheme.current
    val colors = theme.colors
    val gap = theme.spacing.controlGap
    FlowRow(modifier, horizontalArrangement = Arrangement.spacedBy(gap), verticalArrangement = Arrangement.spacedBy(gap)) {
        items.forEach { item ->
            val selected = item.value == chosen
            val interaction = remember { MutableInteractionSource() }
            val hovered = interaction.oiuPressState().hovered && enabled
            val fill = when {
                selected -> colors.ink
                hovered -> colors.hover
                else -> null
            }
            Column(
                Modifier
                    .heightIn(min = 42.dp)
                    .option(selected, enabled, CircleShape, interaction) { pick(item.value) }
                    .then(if (fill != null) Modifier.background(fill, CircleShape) else Modifier)
                    .border(1.dp, if (selected) colors.ink else colors.border, CircleShape)
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
            ) {
                val ink = if (selected) colors.onInk else colors.ink
                BasicText(item.label, style = pillText(15, 22).copy(color = ink))
                item.description?.let {
                    // Upstream keeps it muted; on the chosen ink pill that is the onInk colour, softened.
                    val muted = if (selected) colors.onInk.copy(alpha = colors.onInk.alpha * 0.72f) else colors.muted
                    BasicText(it, style = pillText(14, 21).copy(color = muted))
                }
            }
        }
    }
}

@Composable
private fun pillText(size: Int, lineHeight: Int, weight: Int = 440): TextStyle =
    IntelligentUITheme.typography.body.copy(fontSize = size.sp, lineHeight = lineHeight.sp, fontWeight = FontWeight(weight))

/** Cards: as many columns at least [CARD_MIN] wide as fit, cards of a row equally tall (CSS grid auto-fill). */
@Composable
private fun RadioCards(items: List<OIUOptionItem>, chosen: String, enabled: Boolean, pick: (String) -> Unit, modifier: Modifier) {
    val theme = IntelligentUITheme.current
    val colors = theme.colors
    val gap = theme.spacing.controlGap
    val shape = RoundedCornerShape(theme.radii.xl)
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val columns = cardColumns(maxWidth, gap)
        val width = (maxWidth - gap * (columns - 1)) / columns
        Column(verticalArrangement = Arrangement.spacedBy(gap)) {
            items.chunked(columns).forEach { row ->
                Row(Modifier.height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(gap)) {
                    row.forEach { item ->
                        val selected = item.value == chosen
                        Column(
                            Modifier
                                .width(width)
                                .fillMaxHeight()
                                .option(selected, enabled, shape, null) { pick(item.value) }
                                .then(if (selected) Modifier.background(colors.pressed, shape) else Modifier)
                                .border(if (selected) 2.dp else 1.dp, if (selected) colors.ink else colors.border, shape)
                                // 14 by 16 inside a 1dp border, which Compose draws over the padding.
                                .padding(horizontal = 17.dp, vertical = 15.dp),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            BasicText(item.label, style = pillText(15, 22, weight = 560).copy(color = colors.ink))
                            item.description?.let { BasicText(it, style = pillText(14, 21).copy(color = colors.muted)) }
                        }
                    }
                }
            }
        }
    }
}

private val CARD_MIN: Dp = 200.dp

/** `repeat(auto-fill, minmax(min(100%, 200px), 1fr))`: how many columns fit in [width]. */
internal fun cardColumns(width: Dp, gap: Dp): Int =
    if (width == Dp.Infinity) 1 else maxOf(1, ((width + gap) / (CARD_MIN + gap)).toInt())

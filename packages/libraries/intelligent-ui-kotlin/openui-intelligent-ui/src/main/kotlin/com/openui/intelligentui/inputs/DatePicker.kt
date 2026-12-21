package com.openui.intelligentui

import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.LocalOpenUIFormName
import com.openui.compose.OpenUIBinding
import com.openui.compose.rememberOpenUIField
import java.time.LocalDate
import java.time.YearMonth

/** Dates, min and max are "YYYY-MM-DD". rules takes only required. */
@OpenUIName("DatePicker")
@OpenUIComponent
@Composable
public fun OIUDatePicker(
    value: OpenUIBinding<String>,
    modifier: Modifier = Modifier,
    label: String? = null,
    min: String? = null,
    max: String? = null,
    rules: OIURules? = null,
) {
    val field = rememberOpenUIField(rememberOIUFieldName(label), value, rules)
    val bounds = remember(min, max) { CalendarBounds(min, max) }
    val selected = remember(field.value) { parseCivilDate(field.value) }
    var open by remember { mutableStateOf(false) }
    val trigger = remember { FocusRequester() }
    val close = {
        open = false
        if (field.enabled) trigger.requestFocus()
        Unit
    }
    LaunchedEffect(field.enabled) { if (!field.enabled) open = false }
    OIUField(label, required = rules?.required == true && LocalOpenUIFormName.current != null, error = field.error) {
        Box(modifier) {
            OIUInputPopupTrigger(
                modifier = Modifier.focusRequester(trigger),
                text = selected?.calendarLabel() ?: "Select a date",
                label = label ?: "Select a date",
                placeholder = selected == null,
                open = open && field.enabled,
                enabled = field.enabled,
                invalid = field.error != null,
                onClick = { open = !open },
            )
            if (open && field.enabled) {
                OIUInputPopup(title = label ?: "Calendar", onDismiss = close) {
                    MonthCalendar(bounds = bounds, selected = selected) { day ->
                        field.value = day.toString()
                        close()
                    }
                }
            }
        }
    }
}

@Composable
private fun MonthCalendar(bounds: CalendarBounds, selected: LocalDate?, pick: (LocalDate) -> Unit) {
    val today = remember { LocalDate.now() }
    var month by remember(bounds) { mutableStateOf(bounds.initialMonth(selected ?: today)) }
    val weeks = remember(month) { calendarWeeks(month) }
    val initialFocus = remember { FocusRequester() }
    val focusDay = selected?.takeIf { YearMonth.from(it) == month && bounds.allows(it) }
        ?: today.takeIf { YearMonth.from(it) == month && bounds.allows(it) }
        ?: weeks.asSequence().flatten().filterNotNull().firstOrNull(bounds::allows)
    val theme = IntelligentUITheme.current
    Column(Modifier.width(280.dp).padding(8.dp).selectableGroup()) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            val previous = month.minusMonths(1)
            val next = month.plusMonths(1)
            MonthArrow("Previous month", "chevron-left", bounds.allows(previous)) { month = previous }
            BasicText(month.calendarLabel(), Modifier.weight(1f).semantics { heading() },
                style = theme.typography.label.copy(color = theme.colors.ink, textAlign = TextAlign.Center))
            MonthArrow("Next month", "chevron-right", bounds.allows(next)) { month = next }
        }
        Row {
            listOf("Su", "Mo", "Tu", "We", "Th", "Fr", "Sa").forEach { day ->
                Box(Modifier.weight(1f).heightIn(min = 28.dp), contentAlignment = Alignment.Center) {
                    BasicText(day, style = theme.typography.textXs.copy(color = theme.colors.muted))
                }
            }
        }
        val shape = RoundedCornerShape(theme.radii.full)
        weeks.forEach { week ->
            Row {
                week.forEach { day ->
                    val cell = Modifier.weight(1f).heightIn(min = 36.dp)
                    if (day == null) {
                        Spacer(cell)
                    } else {
                        val enabled = bounds.allows(day)
                        val chosen = day == selected
                        val fill = if (chosen) Modifier.background(theme.colors.ink, shape) else Modifier
                        Box(
                            cell.then(if (day == focusDay) Modifier.focusRequester(initialFocus) else Modifier)
                                .then(fill).semantics { contentDescription = day.calendarDescription() }
                                .selectable(chosen, null, rememberOIUPressIndication(shape), enabled,
                                    Role.RadioButton, onClick = { pick(day) }),
                            contentAlignment = Alignment.Center,
                        ) {
                            BasicText(day.dayOfMonth.toString(), style = theme.typography.textSm.copy(
                                color = when {
                                    chosen -> theme.colors.onInk
                                    !enabled -> theme.colors.faint
                                    else -> theme.colors.ink
                                },
                            ))
                        }
                    }
                }
            }
        }
    }
    LaunchedEffect(Unit) { if (focusDay != null) initialFocus.requestFocus() }
}

@Composable
private fun MonthArrow(label: String, icon: String, enabled: Boolean, navigate: () -> Unit) {
    val theme = IntelligentUITheme.current
    Box(
        Modifier.size(36.dp).semantics { contentDescription = label }
            .oiuPressable(navigate, enabled = enabled, shape = RoundedCornerShape(theme.radii.full)),
        contentAlignment = Alignment.Center,
    ) {
        LucideIcon(icon, 16.dp, if (enabled) theme.colors.ink else theme.colors.faint)
    }
}

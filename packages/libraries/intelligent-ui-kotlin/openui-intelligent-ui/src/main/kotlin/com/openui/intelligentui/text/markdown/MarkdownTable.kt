package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.intelligentui.text.markdown.MarkdownBlock

@Composable
internal fun MarkdownTable(table: MarkdownBlock.Table) {
    val theme = IntelligentUITheme.current
    val shape = RoundedCornerShape(14.dp)
    val rows = remember(table) { listOf(table.head) + table.rows }
    val style = theme.typography.textSm.copy(color = theme.colors.ink, lineHeight = 21.sp)
    val heading = style.copy(fontSize = 13.sp, lineHeight = 19.5.sp, fontWeight = theme.typography.medium)
    BoxWithConstraints(Modifier.fillMaxWidth().clip(shape).border(1.dp, theme.colors.border, shape).padding(1.dp)) {
        val viewport = constraints.maxWidth
        val compact = maxWidth <= 640.dp
        val inset = if (compact) theme.spacing.group else theme.spacing.groupLg
        val scroll = if (constraints.hasBoundedWidth) Modifier.horizontalScroll(rememberScrollState()) else Modifier
        Layout(
            modifier = scroll,
            content = {
                rows.forEachIndexed { rowIndex, row ->
                    if (rowIndex == 0) Box(Modifier.background(theme.colors.surface))
                    row.forEach { cell ->
                        val cellStyle = if (rowIndex == 0) heading else style
                        BasicText(
                            rememberInlineMarkdown(cell.spans, cellStyle),
                            Modifier.padding(horizontal = inset, vertical = if (compact || rowIndex == 0) 11.dp else 13.dp),
                            style = cellStyle,
                            softWrap = rowIndex != 0,
                        )
                    }
                    if (rowIndex < rows.lastIndex) Box(Modifier.background(theme.colors.border))
                }
            },
        ) { measurables, constraints ->
            val widths = IntArray(table.grid.first().size) { 2 * inset.roundToPx() }
            var offset = 0
            rows.forEachIndexed { rowIndex, row ->
                if (rowIndex == 0) offset++
                if (rowIndex == 0 || viewport == Constraints.Infinity) {
                    row.indices.forEach { column ->
                        val intrinsic = measurables[offset + column].maxIntrinsicWidth(Constraints.Infinity)
                        widths[column] = maxOf(widths[column], intrinsic.coerceAtMost(262_142))
                    }
                }
                offset += row.size + if (rowIndex < rows.lastIndex) 1 else 0
            }
            // Give each column an equal share unless its header needs more room.
            if (viewport != Constraints.Infinity) {
                val share = viewport / widths.size
                widths.indices.forEach { column ->
                    widths[column] = maxOf(widths[column], share + if (column < viewport % widths.size) 1 else 0)
                }
            }
            val width = widths.sum()
            val divider = 1.dp.roundToPx()
            val positions = ArrayList<Triple<Placeable, Int, Int>>(measurables.size)
            offset = 0
            var y = 0
            rows.forEachIndexed { rowIndex, row ->
                val background = if (rowIndex == 0) measurables[offset++] else null
                val cells = row.indices.map { column ->
                    measurables[offset++].measure(Constraints(0, widths[column], 0, Constraints.Infinity))
                }
                val height = cells.maxOf { it.height }
                if (background != null) {
                    // The header wash spans all tracks, including empty cells in ragged tables.
                    positions.add(Triple(background.measure(Constraints.fitPrioritizingHeight(width, width, height, height)), 0, y))
                }
                var x = 0
                cells.forEachIndexed { column, cell ->
                    positions.add(Triple(cell, x, y + (height - cell.height) / 2))
                    x += widths[column]
                }
                y += height
                if (rowIndex < rows.lastIndex) {
                    positions.add(Triple(measurables[offset++].measure(Constraints.fitPrioritizingHeight(width, width, divider, divider)), 0, y))
                    y += divider
                }
            }
            layout(width.coerceIn(constraints.minWidth, constraints.maxWidth), y.coerceIn(constraints.minHeight, constraints.maxHeight)) {
                positions.forEach { (child, x, top) -> child.placeRelative(x, top) }
            }
        }
    }
}

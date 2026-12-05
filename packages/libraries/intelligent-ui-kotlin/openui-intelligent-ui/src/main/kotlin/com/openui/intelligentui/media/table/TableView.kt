package com.openui.intelligentui.media.table

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasurePolicy
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.semantics.CollectionInfo
import androidx.compose.ui.semantics.collectionInfo
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import com.openui.intelligentui.IntelligentUITheme
import com.openui.intelligentui.OIUInlineText
import com.openui.intelligentui.OIUNode
import com.openui.intelligentui.OIUNodeItem
import com.openui.intelligentui.OIUPlace
import kotlin.math.roundToInt

@Composable
internal fun TableView(model: TableData, modifier: Modifier = Modifier) {
    if (model.columns.isEmpty()) return
    val theme = IntelligentUITheme.current
    val body = theme.typography.textSm.copy(color = IntelligentUITheme.contentColor)
    val header = theme.typography.textSm.copy(color = theme.colors.muted)
    val measurer = rememberTextMeasurer(cacheSize = 0)
    // A streamed table is a new model on every chunk, a row longer each time. The width of a cell's
    // text is kept by its words, so a chunk measures only the cells it brought.
    val cellWidths = remember(measurer, body, header) { HashMap<String, Int>() }
    val textWidths = remember(model, cellWidths) {
        model.columns.mapIndexed { column, spec ->
            var width = measurer.measure(spec.title, header, softWrap = false).size.width
            for (row in model.rows) {
                val cell = row[column] as? TableCell.Text ?: continue
                width = maxOf(width, cellWidths.getOrPut(cell.text) { measurer.measure(cell.text, body, softWrap = false).size.width })
            }
            width
        }
    }

    val shape = RoundedCornerShape(theme.radii.xl)
    val columns = remember(model.columns) { TableColumns(model.columns) }
    // The cells are composed here, with the rest of the message, and the columns are sized when the
    // table is measured: composing them while measuring (BoxWithConstraints) draws them a pass late,
    // when a streamed message's values may already have been made again (see rememberOIUDraw).
    val viewport = remember { TableViewport() }
    val policy = remember(textWidths, columns, viewport) { TablePolicy(textWidths, columns, viewport) }
    Layout(
        content = {
            model.columns.forEach { spec ->
                Box(Modifier.layoutId(TableSlot.Text)) {
                    BasicText(spec.title, Modifier.semantics { heading() }, header, softWrap = false)
                }
            }
            model.rows.forEachIndexed { index, row ->
                Box(Modifier.layoutId(TableSlot.Separator).background(theme.colors.border))
                // Half the surface wash, as upstream's subtle highlight.
                if (index % 2 == 1) Box(Modifier.layoutId(TableSlot.Stripe).background(theme.colors.surface.let { it.copy(alpha = it.alpha / 2) }))
                TableRowView(index, TableRowCells(row), body)
            }
        },
        modifier = modifier.fillMaxWidth().clip(shape).border(1.dp, theme.colors.border, shape)
            .padding(1.dp).semantics { collectionInfo = CollectionInfo(model.rows.size + 1, model.columns.size) }
            // The width the columns share, read before the scroll unbounds it. With no width to fill
            // the table is as wide as its columns need.
            .layout { measurable, constraints ->
                viewport.width = constraints.maxWidth
                val bounded = if (constraints.hasBoundedWidth) constraints else constraints.copy(maxWidth = measurable.maxIntrinsicWidth(constraints.maxHeight))
                val placeable = measurable.measure(bounded)
                layout(placeable.width, placeable.height) { placeable.place(0, 0) }
            }
            .horizontalScroll(rememberScrollState()),
        measurePolicy = policy,
    )
}

/** What a child of the table's layout is. */
private enum class TableSlot { Stripe, Separator, Text, Component }

/** The width the table has to fill as last measured, in px ([Constraints.Infinity] for none). */
private class TableViewport { var width: Int = Constraints.Infinity }

@Immutable
private data class TableRowCells(val cells: List<TableCell>)

@Immutable
private data class TableColumns(val columns: List<TableColumn>)

/**
 * The table's grid: a header row, then the body rows, a 1dp line above each and every second one
 * on the surface colour.
 * A column is as wide as its widest text or component plus the cell's insets, and the columns share
 * any width left equally; a cell sits at the start of its column (a number column at the end),
 * centred in its row. At most 640dp wide the table is compact: smaller insets and rows.
 */
private class TablePolicy(
    private val textWidths: List<Int>,
    private val columns: TableColumns,
    private val viewport: TableViewport,
) : MeasurePolicy {
    override fun MeasureScope.measure(measurables: List<Measurable>, constraints: Constraints): MeasureResult {
        val count = columns.columns.size
        val available = viewport.width.takeIf { it != Constraints.Infinity }
        val compact = available != null && available <= 640.dp.roundToPx()
        val inset = (if (compact) 12.dp else 16.dp).roundToPx()
        val headerPadding = 11.dp.roundToPx()
        val bodyPadding = (if (compact) 11.dp else 13.dp).roundToPx()
        val line = 1.dp.roundToPx()

        // A cell is measured at the width it needs: text on one line, a component at most as wide as
        // the table's room.
        val room = Constraints(maxWidth = available ?: Constraints.Infinity)
        val placeables = measurables.mapNotNull {
            when (it.layoutId) {
                TableSlot.Text -> it.measure(Constraints())
                TableSlot.Component -> it.measure(room)
                else -> null
            }
        }
        val minimums = List(count) { column ->
            var width = textWidths.getOrElse(column) { 0 }
            var i = column
            while (i < placeables.size) { width = maxOf(width, placeables[i].width); i += count }
            (width + 2 * inset).toFloat()
        }
        val tracks = tableTrackWidths(minimums, available?.toFloat())
        // Column edges rounded from the running sum, so the columns add up to the table's width.
        val edges = IntArray(count + 1)
        var sum = 0f
        for (column in 0 until count) { sum += tracks[column]; edges[column + 1] = sum.roundToInt() }
        val width = edges[count]

        val rows = placeables.chunked(count)
        val heights = rows.mapIndexed { row, cellsOfRow ->
            (cellsOfRow.maxOfOrNull { it.height } ?: 0) + 2 * if (row == 0) headerPadding else bodyPadding
        }
        // The stripe of the second, fourth, ... body row (rows 2, 4, ... of the grid).
        val stripes = measurables.filter { it.layoutId == TableSlot.Stripe }
            .mapIndexed { i, it -> it.measure(Constraints.fixed(width, heights.getOrElse(2 * i + 2) { 0 })) }
        val separators = measurables.filter { it.layoutId == TableSlot.Separator }.map { it.measure(Constraints.fixed(width, line)) }
        val height = heights.sum() + separators.size * line

        return layout(width, height) {
            var y = 0
            rows.forEachIndexed { row, cellsOfRow ->
                if (row > 0) {
                    separators.getOrNull(row - 1)?.placeRelative(0, y)
                    y += line
                    if (row % 2 == 0) stripes.getOrNull(row / 2 - 1)?.placeRelative(0, y)
                }
                cellsOfRow.forEachIndexed { column, cell ->
                    val x = if (columns.columns[column].rightAligned) edges[column + 1] - inset - cell.width else edges[column] + inset
                    cell.placeRelative(x, y + ((heights[row] - cell.height) / 2f).roundToInt())
                }
                y += heights[row]
            }
        }
    }
}

/**
 * The cells of one body row. Its inputs are immutable values compared by content, so a row that did
 * not change is skipped when a streamed chunk adds the next one.
 */
@Composable
private fun TableRowView(index: Int, row: TableRowCells, body: TextStyle) {
    row.cells.forEachIndexed { column, cell ->
        when (cell) {
            is TableCell.Text -> Box(Modifier.layoutId(TableSlot.Text)) { TableText(cell, body) }
            is TableCell.Component -> Box(Modifier.layoutId(TableSlot.Component)) {
                OIUPlace("$index-$column") { OIUNodeItem(OIUNode.Any(cell.value)) }
            }
        }
    }
}

@Composable
private fun TableText(cell: TableCell.Text, style: TextStyle) {
    if (cell.markdown) OIUInlineText(cell.text, style)
    else BasicText(cell.text, style = style, softWrap = false)
}

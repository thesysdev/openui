package com.openui.intelligentui.media.table

import androidx.compose.runtime.Immutable
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIElement
import com.openui.lang.OpenUIValue
import java.math.BigDecimal
import java.math.RoundingMode
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale

@Immutable
internal sealed interface TableCell {
    /** Source for inline Markdown. Formatted numbers can be drawn as plain text. */
    data class Text(val text: String, val markdown: Boolean = true) : TableCell

    /** Pass the original value to the runtime renderer. */
    data class Component(val value: OpenUIValue) : TableCell
}

@Immutable
internal data class TableColumn(val title: String, val rightAligned: Boolean)
@Immutable
internal data class TableData(val columns: List<TableColumn>, val rows: List<List<TableCell>>)

/** Reads evaluated table rows, ignoring non-arrays. Headers are plain text. */
internal fun tableData(columns: List<String>, rows: OpenUIValue): TableData =
    tableData(columns, (rows as? OpenUIArray)?.items.orEmpty().filterIsInstance<OpenUIArray>().map { it.items })

/** Builds display cells in row order, padding short rows and ignoring cells beyond the columns. */
internal fun tableData(columns: List<String>, rows: List<List<OpenUIValue>>): TableData {
    val hasNumber = BooleanArray(columns.size)
    val hasOther = BooleanArray(columns.size)
    val format = DecimalFormat("#,##0.##", DecimalFormatSymbols(Locale.US))
    val cells = rows.map { row ->
        List(columns.size) { index ->
            val value = row.getOrNull(index)
            val number = value?.numberOrNull()
            val source = value?.stringOrNull()
            val string = source?.trim { it in jsSpace }
            when {
                number != null || (string != null && isTableAmount(string)) -> hasNumber[index] = true
                value == null || value.isNull || source == "" || string?.lowercase() in emptyMarkers -> Unit
                else -> hasOther[index] = true
            }
            when {
                value is OpenUIElement -> TableCell.Component(value)
                number != null -> TableCell.Text(formatNumber(number, format), markdown = false)
                value == null || value.isNull -> TableCell.Text("")
                else -> TableCell.Text(value.toJsString(65_536))
            }
        }
    }
    return TableData(columns.mapIndexed { index, name ->
        TableColumn(name, hasNumber[index] && !hasOther[index])
    }, cells)
}

/** Computes column widths from measured minimums and an optional available content width. */
internal fun tableTrackWidths(minimums: List<Float>, available: Float?): List<Float> {
    val share = if (available == null || minimums.isEmpty()) 0f else available / minimums.size
    return minimums.map { maxOf(it, share) }
}

private fun formatNumber(number: Double, format: DecimalFormat): String {
    if (!number.isFinite()) return format.format(number)
    val magnitude = BigDecimal.valueOf(kotlin.math.abs(number)).setScale(2, RoundingMode.HALF_UP)
    val sign = if (number.toRawBits() < 0) "-" else ""
    return sign + format.format(magnitude)
}

private const val jsSpace = "\t\n\u000B\u000C\r \u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF"
private val emptyMarkers = setOf("n/a", "—", "–", "-")
private val amountPattern = Regex("[-+−]?[$€£¥₹]?[$jsSpace]?[0-9][0-9,]*(\\.[0-9]+)?[$jsSpace]?(%|[kKmMbB]|bn)?")

/** Tests a trimmed string against upstream's numeric column pattern. */
internal fun isTableAmount(trimmed: String): Boolean = amountPattern.matches(trimmed)

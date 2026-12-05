package com.openui.intelligentui.media.table

import com.openui.lang.OpenUIValue
import com.openui.lang.EvaluationContext
import com.openui.lang.Library
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

internal class TableLogicTest {
    private fun table(columns: List<String>, json: String): TableData =
        tableData(columns, OpenUIValue.fromJson(json))

    @Test
    fun cellsFollowUpstreamsTextAndNumberRules() {
        val data = table(listOf("A", "B", "C", "D", "E", "F"),
            """[["a **b**",1234.5678,null,true,["x",1],{"k":1}]]""")
        assertEquals(listOf("a **b**", "1,234.57", "", "true", "x,1", "[object Object]"),
            data.rows.single().map { assertIs<TableCell.Text>(it).text })
        assertFalse(assertIs<TableCell.Text>(data.rows.single()[1]).markdown)
    }

    @Test
    fun shortRowsHaveEmptyCellsAndWideRowsAreTruncated() {
        val data = table(listOf("One", "Two"), """[["a","b","c"],["only"],false]""")
        assertEquals(listOf(
            listOf(TableCell.Text("a"), TableCell.Text("b")),
            listOf(TableCell.Text("only"), TableCell.Text("")),
        ), data.rows)
    }

    @Test
    fun numberAndAmountColumnsAlignRight() {
        val table = table(listOf("a", "b", "c", "d", "e", "f"),
            """[[1,"$1.2k","n/a","x","12 %","-"],[2,"€3,000","—","4","−5bn",""]]""")
        assertEquals(listOf(true, true, false, false, true, false), table.columns.map { it.rightAligned })
    }

    @Test
    fun whitespaceOnlyTextIsAColumnVote() {
        val data = table(listOf("A", "B"), """[[1,1],[" ", ""],[" n/A ", " – "]]""")
        assertEquals(listOf(false, true), data.columns.map { it.rightAligned })
    }

    @Test
    fun amountPatternMatchesAsciiDigitsAndJavascriptWhitespace() {
        for (amount in listOf("1", "-1", "+1", "−1", "$1", "€ 1", "1,000.50", "45%", "3k", "2 M", "1bn", "₹10", "1\u00A0%")) {
            assertTrue(isTableAmount(amount), amount)
        }
        for (other in listOf("", "$", "1.", "1.2.3", "a1", "1 k k", "1bnx", "١٢", "--1", "1e5", "1\u0085%")) {
            assertFalse(isTableAmount(other), other)
        }
    }

    @Test
    fun tracksGrowToTheirWidestMeasuredCell() {
        val widths = tableTrackWidths(listOf(50f, 200f, 10f), 300f)
        assertEquals(listOf(100f, 200f, 100f), widths)
        assertEquals(400f, widths.sum())
        assertEquals(listOf(30f, 40f), tableTrackWidths(listOf(30f, 40f), null))
    }

    @Test
    fun appendedAndEditedRowsProduceFreshAlignment() {
        val columns = listOf("A", "B")
        val first = table(columns, """[["a",1],["b",2]]""")
        val appended = table(columns, """[["a",1],["b",2],["c",3]]""")
        assertEquals(first.rows, appended.rows.take(2))
        assertEquals(first.columns, appended.columns)
        val edited = table(columns, """[["a",1],["wide wide wide","x"]]""")
        assertEquals(first.rows[0], edited.rows[0])
        assertNotEquals(first.rows[1], edited.rows[1])
        assertTrue(first.columns[1].rightAligned)
        assertFalse(edited.columns[1].rightAligned)
    }

    @Test
    fun componentCellsKeepTheRuntimeValue() {
        val library = Library.fromJson("""
            {"root":"Badge","schema":{"\u0024defs":{"Badge":{"type":"object","properties":{}}}}}
        """.trimIndent())
        val node = assertNotNull(library.parse("root = Badge()").evaluateRoot(EvaluationContext()))
        val model = tableData(listOf("Badge"), listOf(listOf(node)))
        assertSame(node, assertIs<TableCell.Component>(model.rows.single().single()).value)
        assertFalse(model.columns.single().rightAligned)
    }
}

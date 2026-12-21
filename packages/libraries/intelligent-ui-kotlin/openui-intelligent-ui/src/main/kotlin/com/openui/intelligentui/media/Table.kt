package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.lang.OpenUIValue
import com.openui.intelligentui.media.table.TableView
import com.openui.intelligentui.media.table.tableData

/** Each row lists its cells in column order; a cell may be a component. Number columns align right. */
@OpenUIName("Table")
@OpenUIComponent
@Composable
public fun OIUTable(
    columns: List<String>,
    rows: List<List<OpenUIValue>>,
    modifier: Modifier = Modifier,
) {
    // Keyed by the very rows given: a cell's component must be drawn with the value it was given (see rememberOIUDraw).
    val model = remember(columns, OIUIdentity(rows)) { tableData(columns, rows) }
    TableView(model, modifier)
}

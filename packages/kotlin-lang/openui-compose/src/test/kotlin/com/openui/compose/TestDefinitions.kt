package com.openui.compose

import com.openui.annotations.OpenUITool
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIInternalApi

/** A tool class as an app declares it (`@OpenUITool`), for the runtime tests. */
data class TestSearch(val from: String, val date: String? = null, val seats: Int = 1) : OpenUITool.Returns<List<String>>

/** A custom action as an app declares it (`@OpenUIAction`). */
data class TestCopy(val text: String)

/** A tool without arguments or result. */
data object TestPing : OpenUITool.Returns<Unit>

// What openui-ksp generates for TestSearch, TestPing and TestCopy (`<Name>Tool`, `<Name>Action`),
// written by hand: the runtime's tests run without the processor.

@OptIn(OpenUIInternalApi::class)
val TestSearchTool: OpenUIToolDefinition<TestSearch, List<String>> = OpenUIToolDefinition(
    "search_flights", "Search flights.",
    listOf(OpenUIProp.of("from", OpenUIPropType.Text, required = true), OpenUIProp.of("date", OpenUIPropType.Text),
        OpenUIProp.of("seats", OpenUIPropType.Number, required = true, default = OpenUIValue.of(1.0))),
    OpenUIPropType.ArrayOf(OpenUIPropType.Text),
    "TestSearchTool",
    { o -> o["from"]?.stringOrNull()?.let { TestSearch(it, o["date"]?.stringOrNull(), o["seats"]?.numberOrNull()?.toInt() ?: 1) } },
    { r -> OpenUIArray(r.map { OpenUIValue.of(it) }) },
)

@OptIn(OpenUIInternalApi::class)
val TestPingTool: OpenUIToolDefinition<TestPing, Unit> =
    OpenUIToolDefinition("ping", "", emptyList(), null, "TestPingTool", { TestPing }, { OpenUIValue.NULL })

val TestCopyAction: OpenUIActionDefinition<TestCopy> =
    OpenUIActionDefinition("TestCopy", "", listOf(OpenUIProp.string("text", required = true))) { p -> p["text"]?.stringOrNull()?.let(::TestCopy) }

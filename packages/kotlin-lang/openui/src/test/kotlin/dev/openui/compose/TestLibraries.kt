package dev.openui.compose

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/**
 * A small component library for the runtime's own tests. The runtime ships no components, so these
 * stand in for a real library: the props (names, order, types and roles) follow react-ui's
 * components of the same name, the views are minimal (text, a column or row, a pressable box, a
 * text field). Real components and their tests belong to component libraries.
 */
internal val basicComponents: List<OpenUIComponentDefinition> by lazy {
    listOf(
        StackTest, CardTest, TextContentTest, LabelTest, ButtonTest, ButtonsTest,
        FormTest, FormControlTest, InputTest, ListBlockTest, ListItemTest,
        TableTest, ColTest, BarChartTest, SeriesTest, TagBlockTest,
    )
}

internal fun basicLibrary(): OpenUILibrary = basic

private val basic: OpenUILibrary by lazy { OpenUILibrary(basicComponents, "Stack") }

/** Whether the desktop Skia runtime loads here (the composition tests are skipped without it). */
internal val skiaAvailable: Boolean by lazy { runCatching { org.jetbrains.skiko.Library.load() }.isSuccess }

private val flexProps = listOf(
    OpenUIProp.choice("direction", listOf("row", "column")),
    OpenUIProp.choice("gap", listOf("none", "xs", "s", "m", "l", "xl", "2xl")),
    OpenUIProp.choice("align", listOf("start", "center", "end", "stretch", "baseline")),
    OpenUIProp.choice("justify", listOf("start", "center", "end", "between", "around", "evenly")),
    OpenUIProp.bool("wrap"),
)

/** A column (or a row) with an 8 dp gap; a child that draws nothing takes no box and no gap. */
@Composable
private fun Flex(row: Boolean, content: @Composable () -> Unit) {
    if (row) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { content() }
    else Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { content() }
}

private val StackTest = testComponent(
    name = "Stack",
    description = "Flex container",
    props = listOf(OpenUIProp.children("children", required = true)) + flexProps,
) { ctx -> Flex(ctx.string("direction") == "row") { ctx.Children("children") } }

private val CardTest = testComponent(
    name = "Card",
    description = "Styled container",
    props = listOf(OpenUIProp.children("children", required = true), OpenUIProp.choice("variant", listOf("card", "sunk", "clear"))) + flexProps,
) { ctx -> Flex(ctx.string("direction") == "row") { ctx.Children("children") } }

private val TextContentTest = testComponent(
    name = "TextContent",
    description = "Text block",
    props = listOf(
        OpenUIProp.string("text", required = true),
        OpenUIProp.choice("size", listOf("small", "default", "large", "small-heavy", "large-heavy")),
    ),
) { ctx -> BasicText(ctx.text("text") ?: "") }

private val LabelTest = testComponent(
    name = "Label",
    description = "Text label",
    props = listOf(OpenUIProp.string("text", required = true)),
) { ctx -> BasicText(ctx.text("text") ?: "") }

/** Disabled while streaming; a primary button in a Form validates the form first. */
private val ButtonTest = testComponent(
    name = "Button",
    description = "Clickable button",
    props = listOf(
        OpenUIProp.string("label", required = true),
        OpenUIProp.action("action"),
        OpenUIProp.choice("variant", listOf("primary", "secondary", "tertiary")),
        OpenUIProp.choice("type", listOf("normal", "destructive")),
        OpenUIProp.choice("size", listOf("extra-small", "small", "medium", "large")),
    ),
) { ctx ->
    OpenUIComponentBody(ctx) {
        val label = ctx.text("label") ?: ""
        val action = ctx.actionPlan("action")
        val primary = ctx.string("variant").let { it == null || it == "primary" }
        val trigger = LocalOpenUITrigger.current
        Box(Modifier.testPress(label, !ctx.isStreaming) { trigger(label, action, primary) }) { BasicText(label) }
    }
}

private val ButtonsTest = testComponent(
    name = "Buttons",
    description = "Group of Button components",
    props = listOf(OpenUIProp.children("buttons", of = listOf("Button"), required = true), OpenUIProp.choice("direction", listOf("row", "column"))),
) { ctx -> Flex(ctx.string("direction") != "column") { ctx.Children("buttons") } }

private val FormTest = testComponent(
    name = "Form",
    description = "Form container with fields and explicit action buttons",
    props = listOf(
        OpenUIProp.string("name", required = true),
        OpenUIProp.component("buttons", listOf("Buttons"), required = true),
        OpenUIProp.children("fields", of = listOf("FormControl"), required = true, default = OpenUIValue.fromJson("[]")),
    ),
) { ctx -> OpenUIComponentBody(ctx) { OpenUIForm(ctx.text("name") ?: "") { Flex(false) { ctx.Children("fields"); ctx.Children("buttons") } } } }

/** The label, then the input, which reads the label as its field label. */
private val FormControlTest = testComponent(
    name = "FormControl",
    description = "Field with label, input component, and optional hint text",
    props = listOf(
        OpenUIProp.string("label", required = true),
        OpenUIProp.component("input", listOf("Input"), required = true),
        OpenUIProp.string("hint"),
    ),
) { ctx ->
    val label = ctx.text("label") ?: ""
    Column {
        BasicText(label)
        CompositionLocalProvider(LocalOpenUIFieldLabel provides label) { ctx.Children("input") }
    }
}

private val inputRules = OpenUIPropType.ObjectOf(listOf(
    OpenUIProp.bool("required"), OpenUIProp.bool("email"), OpenUIProp.bool("url"), OpenUIProp.bool("numeric"),
    OpenUIProp.number("min"), OpenUIProp.number("max"), OpenUIProp.number("minLength"), OpenUIProp.number("maxLength"),
    OpenUIProp.string("pattern"),
))

private val InputTest = testComponent(
    name = "Input",
    props = listOf(
        OpenUIProp.string("name", required = true),
        OpenUIProp.string("placeholder"),
        OpenUIProp.choice("type", listOf("text", "email", "password", "number", "url")),
        OpenUIProp.of("rules", inputRules),
        OpenUIProp.string("value", bindable = true),
    ),
) { ctx ->
    OpenUIComponentBody(ctx) {
        val name = ctx.text("name") ?: ""
        val field = rememberOpenUIField(name, ctx.binding<OpenUIValue>("value", OpenUIValue.NULL, { it }, { it }), OpenUIRules.of(ctx.value("rules")))
        val text = field.value.let { if (it.isNull) "" else ctx.textOf(it) }
        val error = field.error
        val enabled = field.enabled
        BasicTextField(
            text, { field.value = OpenUIValue.of(it) },
            Modifier.onFocusChanged { field.focusChanged(it.isFocused) }.semantics {
                this[OpenUISemantics.FieldName] = name
                if (error != null) error(error)
                if (!enabled) disabled()
            },
            enabled = enabled,
        )
    }
}

private val ListBlockTest = testComponent(
    name = "ListBlock",
    description = "A list of items",
    props = listOf(
        OpenUIProp.children("items", of = listOf("ListItem"), required = true),
        OpenUIProp.choice("variant", listOf("number", "image")),
        OpenUIProp.choice("size", listOf("default", "small")),
    ),
) { ctx ->
    OpenUIComponentBody(ctx) {
        val trigger = LocalOpenUITrigger.current
        Column {
            for (c in ctx.childrenOf("items")) {
                val item = ctx.contextOf(c) ?: continue
                val title = item.text("title") ?: ""
                val plan = item.actionPlan("action")
                val press = if (item.isTruthy("action")) Modifier.testPress(title) { trigger(title, plan, false) } else Modifier
                Box(press) { BasicText(title) }
            }
        }
    }
}

private val ListItemTest = testModel(
    name = "ListItem",
    description = "Item in a ListBlock",
    props = listOf(
        OpenUIProp.string("title", required = true),
        OpenUIProp.string("subtitle"),
        OpenUIProp.objectOf("image", listOf(OpenUIProp.of("src", OpenUIPropType.Text, required = true), OpenUIProp.of("alt", OpenUIPropType.Text, required = true))),
        OpenUIProp.string("actionLabel"),
        OpenUIProp.action("action"),
    ),
)

private val TableTest = testComponent(
    name = "Table",
    description = "Data table, column-oriented",
    props = listOf(OpenUIProp.children("columns", of = listOf("Col"), required = true)),
) { ctx -> BasicText("table") }

private val ColTest = testModel(
    name = "Col",
    description = "Column definition",
    props = listOf(
        OpenUIProp.string("label", required = true),
        OpenUIProp.any("data", required = true),
        OpenUIProp.choice("type", listOf("string", "number", "action")),
    ),
)

private val BarChartTest = testComponent(
    name = "BarChart",
    description = "Vertical bars",
    props = listOf(
        OpenUIProp.array("labels", OpenUIPropType.Text, required = true),
        OpenUIProp.of("series", OpenUIPropType.ArrayOf(OpenUIPropType.Component(listOf("Series"))), required = true),
        OpenUIProp.choice("variant", listOf("grouped", "stacked")),
        OpenUIProp.string("xLabel"),
        OpenUIProp.string("yLabel"),
        OpenUIProp.number("height"),
    ),
) { ctx -> BasicText("chart") }

private val SeriesTest = testModel(
    name = "Series",
    description = "One data series",
    props = listOf(OpenUIProp.string("category", required = true), OpenUIProp.array("values", OpenUIPropType.Number, required = true)),
)

private val TagBlockTest = testComponent(
    name = "TagBlock",
    description = "tags is an array of strings",
    props = listOf(OpenUIProp.array("tags", OpenUIPropType.Text, required = true), OpenUIProp.choice("size", listOf("sm", "md", "lg"))),
) { ctx -> Row { ctx.Children("tags") } }

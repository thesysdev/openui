package com.openui.fixture.namedtypes

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIFunction
import com.openui.annotations.OpenUIName
import com.openui.annotations.OpenUITool
import com.openui.compose.LocalOpenUIStatementId
import com.openui.compose.OpenUIBinding
import com.openui.compose.OpenUIChildren
import com.openui.compose.OpenUILibrary
import com.openui.compose.rememberOpenUIField

// Named types, against lang-core (resources named-types/reference.mjs): @OpenUIName on components, props,
// enum entries and types; a two-way value of a union; a union case that is a children list; functions
// returning unions, records, objects and a nullable number; per-argument tool descriptions.

/** An icon. */
@OpenUIComponent
@Composable
fun Icon(name: String) {
    BasicText("icon $name")
}

/** A colour, printed by name. */
@OpenUIName("Color")
enum class Color { red, @OpenUIName("dark-green") darkGreen }

/** A point, printed by name. */
@OpenUIName("Point")
data class Point(val x: Double, val y: Double)

/** Text, or icons in its place. */
sealed interface TextBody {
    @JvmInline value class Plain(val v: String) : TextBody
    @JvmInline value class Icons(val v: List<IconComponent>) : TextBody
}

/** Text or children. */
@OpenUIName("Text")
@OpenUIComponent
@Composable
fun OIUText(text: TextBody, color: Color? = null) {
    when (text) {
        is TextBody.Plain -> BasicText("text ${text.v} ${color ?: ""}")
        is TextBody.Icons -> text.v.forEach { it() }
    }
}

/** What a box holds, printed by name. */
@OpenUIName("Node")
sealed interface Node {
    @JvmInline value class TextNode(val v: OIUTextComponent) : Node
    @JvmInline value class IconNode(val v: IconComponent) : Node
}

/** A label, or children. */
sealed interface Trigger {
    @JvmInline value class Label(val v: String) : Trigger
    @JvmInline value class Kids(val v: List<Node>) : Trigger
}

/** A box. */
@OpenUIComponent
@Composable
fun Box(children: List<Node>, background: Color? = null, at: Point? = null, @OpenUIName("in") inside: String? = null, trigger: Trigger? = null) {
    Column {
        BasicText("box ${background ?: ""} ${at?.x ?: ""} ${inside ?: ""}")
        when (trigger) {
            is Trigger.Label -> BasicText("trigger ${trigger.v}")
            is Trigger.Kids -> trigger.v.forEach { it() }
            null -> Unit
        }
        children.forEach { it() }
    }
}

/** A string or a number. */
sealed interface Value {
    @JvmInline value class Text(val v: String) : Value
    @JvmInline value class Number(val v: Double) : Value
}

/** An input. */
@OpenUIComponent
@Composable
fun Input(name: String, value: OpenUIBinding<Value?>) {
    val field = rememberOpenUIField(name, value)
    BasicText("input $name ${when (val v = field.value) { is Value.Text -> v.v; is Value.Number -> v.v.toString(); null -> "" }}")
}

/** What Pick returns. */
sealed interface Picked {
    @JvmInline value class Text(val v: String) : Picked
    @JvmInline value class Number(val v: Double) : Picked
}

/** Picks. */
@OpenUIFunction
fun pick(`in`: String, limit: Double? = null, key: String): Picked? = if (limit == 0.0) null else Picked.Text(`in` + key)

/** Stats. */
@OpenUIFunction
fun stats(values: List<Double>): Map<String, Double> = mapOf("sum" to values.sum())

/** Halves. */
@OpenUIFunction
fun half(x: Double): Double? = if (x == 0.0) null else x / 2

/** A place. */
data class Place(val x: Double, val y: Double? = null)

/** Where. */
@OpenUIFunction
fun where(id: String): Place = Place(id.length.toDouble())

/**
 * Find places.
 *
 * @property query What to look for.
 * @property limit At most this many.
 */
@OpenUITool
data class FindPlaces(val query: String, val limit: Double? = null) : OpenUITool.Returns<List<String>>

/** A row that keeps its state under its statement: `pick = Picker(...)` keeps it under "pick". */
@OpenUIComponent
@Composable
fun Picker(value: OpenUIBinding<String?>) {
    val field = rememberOpenUIField(LocalOpenUIStatementId.current ?: "picker", value)
    BasicText("picker ${LocalOpenUIStatementId.current} ${field.value ?: ""}")
}

/** Tells its children apart by component. */
@OpenUIComponent
@Composable
fun Popover(children: OpenUIChildren) {
    Column {
        BasicText("popover " + children.joinToString { c ->
            val icon = c.component(IconComponent)
            when {
                icon != null -> "icon:${icon.name}"
                c.component(OIUTextComponent) != null -> "text"
                c.component(PickerComponent) != null -> "picker"
                else -> "other"
            }
        })
        children()
    }
}

/** The library of reference.mjs. */
val NamedTypesLibrary: OpenUILibrary = OpenUILibrary(
    root = BoxComponent,
    components = listOf(BoxComponent, OIUTextComponent, IconComponent, InputComponent),
    functions = listOf(PickFunction, StatsFunction, WhereFunction, HalfFunction),
    tools = listOf(FindPlacesTool),
)

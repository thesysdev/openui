package com.openui.fixture

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row as HorizontalRow
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import com.openui.annotations.OpenUIAction
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIFunction
import com.openui.annotations.OpenUIModel
import com.openui.annotations.OpenUIName
import com.openui.annotations.OpenUITool
import com.openui.compose.OpenUIActionPlan
import com.openui.compose.OpenUIBinding
import com.openui.compose.OpenUIGroup
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUIRules
import com.openui.compose.rememberOpenUIField

// The shared cross-platform fixture: reference.mjs (react-lang's zod) written with the typed API, the
// same library iOS writes. The four kinds: components (Screen, FlightCard, LineChart, Tabs, Row,
// SeatPicker, PassengerCount), models (Series, TabItem), an inline object (ImageRef) and unions
// (ScreenChild, TabContent, Leading); an action, a function and a tool.

enum class Cabin { economy, business, @OpenUIName("premium-economy") premiumEconomy }

/** A flight between two airports. */
@OpenUIComponent
@Composable
fun FlightCard(from: String, to: String, price: Double? = null, cabin: Cabin = Cabin.economy, onBook: OpenUIActionPlan? = null) {
    Column(Modifier.clickable(enabled = onBook != null) { onBook?.invoke() }) {
        BasicText("$from → $to ${cabin.name}")
        price?.let { BasicText(it.toString()) }
    }
}

/** One data series. */
@OpenUIModel
data class Series(val name: String, val values: List<Double>)

/** Lines over categories. */
@OpenUIComponent
@Composable
fun LineChart(labels: List<String>, series: List<Series>) {
    // The parent of a model reads its fields.
    BasicText(labels.joinToString() + ": " + series.joinToString { "${it.name}=${it.values}" })
}

/** What a tab shows: components only, so `it()` draws any of them. */
sealed interface TabContent {
    @JvmInline value class Flight(val v: FlightCardComponent) : TabContent
    @JvmInline value class Chart(val v: LineChartComponent) : TabContent
}

/** One tab. */
@OpenUIModel
data class TabItem(val label: String, val content: List<TabContent>)

/** Tabs over content. */
@OpenUIComponent
@Composable
fun Tabs(items: List<TabItem>) {
    var selected by remember { mutableIntStateOf(0) }
    Column {
        HorizontalRow { items.forEachIndexed { i, tab -> BasicText(tab.label, Modifier.clickable { selected = i }) } }
        items.getOrNull(selected)?.content?.forEach { it() }
    }
}

/** An image: an inline object (no annotation). */
data class ImageRef(val src: String, val alt: String? = null)

/** What leads a row: a text, an image or a flight. */
sealed interface Leading {
    @JvmInline value class Text(val v: String) : Leading
    @JvmInline value class Image(val v: ImageRef) : Leading
    @JvmInline value class Flight(val v: FlightCardComponent) : Leading
}

/** A row with a leading item. */
@OpenUIComponent
@Composable
fun Row(leading: Leading, title: String) {
    HorizontalRow {
        when (leading) {
            is Leading.Text -> BasicText(leading.v)
            is Leading.Image -> BasicText(leading.v.alt ?: leading.v.src)
            is Leading.Flight -> leading.v()
        }
        BasicText(title)
    }
}

/** Pick a seat. */
@OpenUIComponent
@Composable
fun SeatPicker(name: String, seats: List<String>, rules: OpenUIRules? = null, value: OpenUIBinding<String?>) {
    val seat = rememberOpenUIField(name, value, rules)
    Column {
        seats.forEach { s -> BasicText(s, Modifier.clickable(enabled = seat.enabled) { seat.value = s }) }
        BasicTextField(seat.value ?: "", { seat.value = it }, Modifier.onFocusChanged { seat.focusChanged(it.isFocused) }, enabled = seat.enabled)
        seat.error?.let { BasicText(it) }
    }
}

/** Count passengers. */
@OpenUIComponent
@Composable
fun PassengerCount(count: OpenUIBinding<Double>) {
    HorizontalRow {
        BasicText("-", Modifier.clickable { count.value -= 1 })
        BasicText(count.value.toString())
        BasicText("+", Modifier.clickable { count.value += 1 })
    }
}

/** Anything a screen holds: components only. */
sealed interface ScreenChild {
    @JvmInline value class TabsChild(val v: TabsComponent) : ScreenChild
    @JvmInline value class RowChild(val v: RowComponent) : ScreenChild
    @JvmInline value class Seat(val v: SeatPickerComponent) : ScreenChild
    @JvmInline value class Passengers(val v: PassengerCountComponent) : ScreenChild
    @JvmInline value class Flight(val v: FlightCardComponent) : ScreenChild
}

/** A screen. */
@OpenUIComponent
@Composable
fun Screen(title: String, children: List<ScreenChild>) {
    Column {
        BasicText(title)
        children.forEach { it() }
    }
}

/** Copy a text. */
@OpenUIAction
data class CopyToClipboard(val text: String)

/** Join amount and currency. */
@OpenUIFunction
fun formatPrice(amount: Double, currency: String): String = "$currency $amount"

/** One flight a search found. */
data class FlightResult(val code: String, val price: Double)

/** Search flights between two airports. */
@OpenUITool
data class SearchFlights(val from: String, val to: String, val date: String? = null) : OpenUITool.Returns<List<FlightResult>>

/** The fixture's library, in reference.mjs's order. */
val FixtureLibrary: OpenUILibrary = OpenUILibrary(
    root = ScreenComponent,
    components = listOf(
        ScreenComponent, FlightCardComponent, SeriesModel, LineChartComponent, TabItemModel, TabsComponent, RowComponent,
        SeatPickerComponent, PassengerCountComponent,
    ),
    componentGroups = listOf(
        OpenUIGroup("Travel", listOf(ScreenComponent, FlightCardComponent, RowComponent, TabsComponent, TabItemModel), notes = listOf("- Show flights as FlightCard.")),
        OpenUIGroup("Charts", listOf(LineChartComponent, SeriesModel)),
        OpenUIGroup("Forms", listOf(SeatPickerComponent, PassengerCountComponent), notes = listOf("- Wrap fields in a form.")),
    ),
    functions = listOf(FormatPriceFunction),
    actions = listOf(CopyToClipboardAction),
    tools = listOf(SearchFlightsTool),
)

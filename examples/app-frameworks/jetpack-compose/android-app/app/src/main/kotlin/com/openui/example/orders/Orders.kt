package com.openui.example.orders

import com.openui.compose.OpenUITools
import com.openui.compose.openUITools
import com.openui.lang.get
import kotlinx.coroutines.delay

// The orders the app shows, and how it answers the model's `Query("get_orders", ...)`. The tool is
// described to the model on the backend (backend/src/tools.ts), as a web app's tools are: keep the
// name, the `status` argument and the fields of an order the same in both places.

/** An order's status, as get_orders returns and filters it. */
@Suppress("EnumEntryName")
enum class OrderStatus { pending, shipped, delivered }

/**
 * An order.
 * @property id the order ID, such as ORD-1042
 * @property item what was ordered
 * @property total the total in USD
 * @property status pending, shipped or delivered
 * @property placedOn the date the order was placed, YYYY-MM-DD
 * @property trackingUrl the carrier's tracking page
 */
data class Order(
    val id: String,
    val item: String,
    val total: Double,
    val status: OrderStatus,
    val placedOn: String,
    val trackingUrl: String,
)

/** The orders get_orders answers with: the SwiftUI example's five. A real app calls its own API here. */
object OrdersApi {
    val all = listOf(
        Order("ORD-1048", "Noise-cancelling headphones", 249.0, OrderStatus.pending, "2026-12-02", "https://www.example.com/track/ORD-1048"),
        Order("ORD-1045", "Trail running shoes", 129.0, OrderStatus.shipped, "2026-11-28", "https://www.example.com/track/ORD-1045"),
        Order("ORD-1042", "Espresso grinder", 189.0, OrderStatus.shipped, "2026-11-24", "https://www.example.com/track/ORD-1042"),
        Order("ORD-1039", "Wool blanket", 89.0, OrderStatus.delivered, "2026-11-15", "https://www.example.com/track/ORD-1039"),
        Order("ORD-1033", "Desk lamp", 59.0, OrderStatus.delivered, "2026-11-03", "https://www.example.com/track/ORD-1033"),
    )

    suspend fun orders(status: OrderStatus?): List<Order> {
        delay(400)   // as a network call would take
        return if (status == null) all else all.filter { it.status == status }
    }
}

/** How the app answers the model's tool calls (`Query("get_orders", ...)`). */
val AppTools: OpenUITools = openUITools {
    tool("get_orders") { args ->
        // `status` is optional; a value that is not a status means all orders.
        val status = args["status"]?.stringOrNull()?.let { name -> OrderStatus.entries.find { it.name == name } }
        OrdersApi.orders(status).map { it.toValue() }
    }
}

/** An order as the tool returns it: the fields backend/src/tools.ts lists. */
private fun Order.toValue(): Map<String, Any> = mapOf(
    "id" to id,
    "item" to item,
    "total" to total,
    "status" to status.name,
    "placedOn" to placedOn,
    "trackingUrl" to trackingUrl,
)

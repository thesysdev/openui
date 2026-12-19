package com.openui.example.orders

import com.openui.annotations.OpenUITool
import com.openui.compose.OpenUITools
import com.openui.compose.openUITools
import kotlinx.coroutines.delay

// The app's one tool and its data. The spec export loads this file's declarations on the JVM (the
// library lists the tool): keep them free of Android classes.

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

/**
 * The user's orders, newest first.
 * @property status only the orders with this status; leave it out for all orders
 */
@OpenUITool
data class GetOrders(val status: OrderStatus? = null) : OpenUITool.Returns<List<Order>>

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
    on(GetOrdersTool) { args -> OrdersApi.orders(args.status) }
}

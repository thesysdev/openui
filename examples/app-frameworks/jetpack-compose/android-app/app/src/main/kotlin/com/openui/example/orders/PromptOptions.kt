package com.openui.example.orders

import com.openui.intelligentui.IntelligentUIPromptOptions

// The orders card: the rows and the chart read the get_orders query directly.
private val ordersExample = """
Example 4: The user's orders from the get_orders tool, one OrderRow each, and a chart of their totals:

root = Card([Title("Your orders", "md"), rows, chart])
orders = Query("get_orders", {}, [])
rows = Col(@Each(orders, "o", OrderRow(o.item, o.id, o.status, o.total, @OpenUrl(o.trackingUrl))), 1)
chart = Chart("bar", orders, "item", ["total"])
""".trim()

// The return form: its submit sends the form's state back as the next user turn.
private val returnFormExample = """
Example 5: The user wants to return something:

root = Card([Title("Request a return", "md"), returnForm])
returnForm = Form([Input(${'$'}orderId, "Order ID", "text", null, {required: true}), Select(${'$'}reason, ["Damaged", "Wrong item", "No longer needed"], "Reason", "Choose a reason", {required: true}), Button("Submit return", @ToAssistant("Request a return"))])
${'$'}orderId = ""
${'$'}reason = ""
""".trim()

/**
 * What the backend's system prompt adds to the library's components: Intelligent UI's own rules
 * and examples, plus the app's. `openuiExportSpec` writes them into `backend/openui-spec.json`
 * with the library (`openui { promptOptions = "AppPromptOptions" }` in build.gradle.kts).
 */
val AppPromptOptions = IntelligentUIPromptOptions.with {
    toolExamples += ordersExample
    toolExamples += returnFormExample
    additionalRules += "Show orders with the get_orders tool; never make up orders."
    additionalRules += "Show each order as an OrderRow that opens its tracking page with @OpenUrl(o.trackingUrl)."
    additionalRules += "When the user wants to return an item, show the return form: ask only for the order ID and the reason."
}

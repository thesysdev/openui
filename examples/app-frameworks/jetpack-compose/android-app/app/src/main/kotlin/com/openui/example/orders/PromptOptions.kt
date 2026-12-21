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

// The confirmation: the order is read from get_orders, never written by the model.
private val returnConfirmationExample = """
Example 6: The user submitted the return form (Form state: {"orderId": "ORD-1042", "reason": "Wrong item"}):

root = Card([Title("Return requested", "md"), Text("Reason: Wrong item", "sm", "muted"), order])
orders = Query("get_orders", {}, [])
order = Col(@Each(@Filter(orders, "id", "==", "ORD-1042"), "o", OrderRow(o.item, o.id, o.status, o.total, @OpenUrl(o.trackingUrl))), 1)
""".trim()

/**
 * What the backend's system prompt adds to the library's components: Intelligent UI's own rules
 * and examples, plus the app's. `openuiExportSpec` writes them into `backend/openui-spec.json`
 * with the library (`openui { promptOptions = "AppPromptOptions" }` in build.gradle.kts).
 */
val AppPromptOptions = IntelligentUIPromptOptions.with {
    toolExamples += ordersExample
    toolExamples += returnFormExample
    toolExamples += returnConfirmationExample
    additionalRules += "Show orders with the get_orders tool; never make up orders."
    additionalRules += "Show each order as an OrderRow that opens its tracking page with @OpenUrl(o.trackingUrl)."
    additionalRules += "When the user wants to return an item, show the return form from the example: exactly two fields, an Input for the order ID and a Select for the reason, then the submit Button. Add no other field: no comments, details or notes."
    additionalRules += "After the return form is submitted, confirm it with the order ID and the reason from the form state, and show that order as an OrderRow filtered from get_orders. You cannot see what a tool returns, so never write an item name, a price, a refund amount, a reference number or a date yourself."
}

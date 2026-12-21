import OpenUI
import OpenUIIntelligentUI

/// The library the model writes for and its prompt options, which the backend's
/// `openui-spec.json` is exported from: Intelligent UI's components and functions, as published, plus the app's own `OrderRow`
/// component. The spec test (OrdersChatSpecTests) compiles this file with
/// the files it names: keep it free of the rest of the app.
enum AppLibrary {
    static let library: OpenUILibrary = IntelligentUI.library.extend(
        components: [OrderRow.self],
        componentGroups: [
            OpenUIGroup("Orders", [OrderRow.self], notes: [
                "- OrderRow draws one order from get_orders: OrderRow(o.item, o.id, o.status, o.total, @OpenUrl(o.trackingUrl)).",
            ]),
        ])

    /// What the backend's system prompt adds to the library's components: Intelligent UI's own
    /// rules and examples, plus the app's. The spec test writes them into `openui-spec.json` with
    /// the library.
    static let promptOptions: OpenUIPromptOptions = {
        var options = IntelligentUI.promptOptions
        options.toolExamples += [ordersExample, returnFormExample, returnConfirmationExample]
        options.additionalRules += [
            "Show orders with the get_orders tool; never make up orders.",
            "Show each order as an OrderRow that opens its tracking page with @OpenUrl(o.trackingUrl).",
            "When the user wants to return an item, show the return form from the example: exactly two fields, an Input for the order ID and a Select for the reason, then the submit Button. Add no other field: no comments, details or notes.",
            "After the return form is submitted, confirm it with the order ID and the reason from the form state, and show that order as an OrderRow filtered from get_orders. You cannot see what a tool returns, so never write an item name, a price, a refund amount, a reference number or a date yourself.",
        ]
        return options
    }()

    // The orders card: the rows and the chart read the get_orders query directly.
    private static let ordersExample = """
        Example 4: The user's orders from the get_orders tool, one OrderRow each, and a chart of their totals:

        root = Card([Title("Your orders", "md"), rows, chart])
        orders = Query("get_orders", {}, [])
        rows = Col(@Each(orders, "o", OrderRow(o.item, o.id, o.status, o.total, @OpenUrl(o.trackingUrl))), 1)
        chart = Chart("bar", orders, "item", ["total"])
        """

    // The return form: its submit sends the form's state back as the next user turn.
    private static let returnFormExample = """
        Example 5: The user wants to return something:

        root = Card([Title("Request a return", "md"), returnForm])
        returnForm = Form([Input($orderId, "Order ID", "text", null, {required: true}), Select($reason, ["Damaged", "Wrong item", "No longer needed"], "Reason", "Choose a reason", {required: true}), Button("Submit return", @ToAssistant("Request a return"))])
        $orderId = ""
        $reason = ""
        """

    // The confirmation: the order is read from get_orders, never written by the model.
    private static let returnConfirmationExample = """
        Example 6: The user submitted the return form (Form state: {"orderId": "ORD-1042", "reason": "Wrong item"}):

        root = Card([Title("Return requested", "md"), Text("Reason: Wrong item", "sm", "muted"), order])
        orders = Query("get_orders", {}, [])
        order = Col(@Each(@Filter(orders, "id", "==", "ORD-1042"), "o", OrderRow(o.item, o.id, o.status, o.total, @OpenUrl(o.trackingUrl))), 1)
        """
}

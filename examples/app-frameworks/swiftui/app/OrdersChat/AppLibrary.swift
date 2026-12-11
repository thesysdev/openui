import OpenUI
import OpenUIIntelligentUI

/// The library the model writes for, and the one the backend's `openui-spec.json` is exported
/// from: Intelligent UI's components and functions, as published, plus the app's own `OrderRow`
/// component and `get_orders` tool. The spec test (OrdersChatSpecTests) compiles this file with
/// the files it names: keep it free of the rest of the app.
enum AppLibrary {
    static let library: OpenUILibrary = IntelligentUI.library.extend(
        components: [OrderRow.self],
        componentGroups: [
            OpenUIGroup("Orders", [OrderRow.self], notes: [
                "- OrderRow draws one order from get_orders: OrderRow(o.item, o.id, o.status, o.total, @OpenUrl(o.trackingUrl)).",
            ]),
        ],
        tools: [GetOrders.self])
}

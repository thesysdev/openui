import OpenUI

// The orders the app shows, and how it answers the model's `Query("get_orders", ...)`. The tool is
// described to the model on the backend (backend/src/tools.ts), as a web app's tools are: keep the
// name, the `status` argument and the fields of an order the same in both places. The spec test
// (OrdersChatSpecTests) compiles this file with AppLibrary.swift and OrderRow.swift: keep it free of
// the rest of the app.

/// An order's status, as get_orders returns and filters it.
enum OrderStatus: String, OpenUIChoice {
    case pending, shipped, delivered
}

/// An order.
struct Order {
    /// the order ID, such as ORD-1042
    var id: String
    /// what was ordered
    var item: String
    /// the total in USD
    var total: Double
    /// pending, shipped or delivered
    var status: OrderStatus
    /// the date the order was placed, YYYY-MM-DD
    var placedOn: String
    /// the carrier's tracking page
    var trackingUrl: String

    /// The order as the tool returns it: the fields backend/src/tools.ts lists.
    var value: OpenUIValue {
        .record([
            ("id", .string(id)), ("item", .string(item)), ("total", .number(total)),
            ("status", .string(status.rawValue)), ("placedOn", .string(placedOn)),
            ("trackingUrl", .string(trackingUrl)),
        ])
    }
}

/// The orders get_orders answers with: the Jetpack Compose example's five. A real app calls its own
/// API here.
enum OrdersAPI {
    static let all = [
        Order(id: "ORD-1048", item: "Noise-cancelling headphones", total: 249, status: .pending,
              placedOn: "2026-12-02", trackingUrl: "https://www.example.com/track/ORD-1048"),
        Order(id: "ORD-1045", item: "Trail running shoes", total: 129, status: .shipped,
              placedOn: "2026-11-28", trackingUrl: "https://www.example.com/track/ORD-1045"),
        Order(id: "ORD-1042", item: "Espresso grinder", total: 189, status: .shipped,
              placedOn: "2026-11-24", trackingUrl: "https://www.example.com/track/ORD-1042"),
        Order(id: "ORD-1039", item: "Wool blanket", total: 89, status: .delivered,
              placedOn: "2026-11-15", trackingUrl: "https://www.example.com/track/ORD-1039"),
        Order(id: "ORD-1033", item: "Desk lamp", total: 59, status: .delivered,
              placedOn: "2026-11-03", trackingUrl: "https://www.example.com/track/ORD-1033"),
    ]

    /// `get_orders` as the model calls it: `status` is optional, and a value that is not a status
    /// means all orders.
    static func getOrders(_ arguments: OpenUIValue) async throws -> OpenUIValue {
        let status = arguments[key: "status"]?.stringValue.flatMap(OrderStatus.init(rawValue:))
        return .list(try await orders(status).map(\.value))
    }

    /// The orders with `status`, or all of them, after a short wait as a network call would take.
    static func orders(_ status: OrderStatus?) async throws -> [Order] {
        try await Task.sleep(for: .milliseconds(400))
        guard let status else { return all }
        return all.filter { $0.status == status }
    }
}

/// How the app answers the model's tool calls (`Query("get_orders", ...)`).
let appTools = OpenUITools(["get_orders": { args in try await OrdersAPI.getOrders(args) }])

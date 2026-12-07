// Reading and pressing the app's OrderRow components through the accessibility tree.
#if os(macOS)
import AppKit
import XCTest
@testable import OrdersChat

extension HostedChat {
    /// The order rows on screen (OrderRow's identifier), each as the texts it shows, joined.
    var orderRows: [String] {
        elements().filter { $0.identifier == "OrderRow" }.map(\.shownText)
    }

    /// Presses the order row that shows `item`.
    func pressOrderRow(_ item: String, file: StaticString = #filePath, line: UInt = #line) {
        guard let row = elements().first(where: { $0.identifier == "OrderRow" && $0.shownText.contains(item) }) else {
            return XCTFail("no order row for \"\(item)\" in \(orderRows)", file: file, line: line)
        }
        row.press()
        settle(seconds: 0.1)
    }
}

extension Element {
    /// The element's label and the texts inside it, in reading order.
    var shownText: String {
        var parts: [String] = []
        func visit(_ node: AnyObject) {
            if let label = node.accessibilityLabel?(), !label.isEmpty { parts.append(label) }
            if let value = (node.accessibilityValue as (() -> Any?)?)?() as? String, !value.isEmpty { parts.append(value) }
            (node.accessibilityChildren?() ?? []).forEach { visit($0 as AnyObject) }
        }
        visit(node)
        return parts.joined(separator: " ")
    }
}
#endif

// Text: upstream's lib/Text over components/Text. A paragraph with the inline
// marks; as a list, its strings and inline components (Icon, Badge, Link,
// Math...) flow together in one paragraph (InlineParagraph).
import OpenUI
import SwiftUI

/// A Text's size.
enum OIUTextSize: String, OpenUIChoice {
    case xs, sm, md, lg
}

/// A Text's weight.
enum OIUTextWeight: String, OpenUIChoice {
    case normal, medium, semibold
}

/// Paragraph; supports **bold**, *italic*, `code` and [links](https://…). text may be a list mixing strings and inline components: [Icon("clock", "sm"), " 25 min · ", Badge("Easy")].
@OpenUIName("Text")
@OpenUIComponent
struct OIUText: View {
    var text: OIUSlot
    var size: OIUTextSize?
    var color: OIUColor?
    var weight: OIUTextWeight?
    var italic: Bool?
    var lineThrough: Bool?
    var tabularNums: Bool?
    var maxLines: Double?

    var body: some View {
        TextLeaf(props: props)
    }

    var props: TextLeafProps {
        var props = TextLeafProps(kind: .text, text: "", textSize: size, color: color, weight: weight,
                                  italic: italic == true, lineThrough: lineThrough == true,
                                  tabularNums: tabularNums == true, maxLines: maxLines)
        switch text {
        case let .text(string): props.text = string
        case let .nodes(nodes): props.parts = nodes
        }
        return props
    }

    /// The text it shows, without its components (for a Popover trigger's label).
    var words: String {
        switch text {
        case let .text(string): string
        case let .nodes(nodes): InlinePart.parts(nodes).map(\.string).joined()
        }
    }
}

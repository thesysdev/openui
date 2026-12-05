// Title: upstream's lib/Title over components/Title. A heading whose level
// follows its size; its text takes the inline marks, its strong runs weight
// 900 and its figures are tabular.
import OpenUI
import SwiftUI

/// A Title's size.
enum OIUTitleSize: String, OpenUIChoice {
    case sm, md, lg, xl
    case xl2 = "2xl"
    case xl3 = "3xl"
}

/// Heading; md for a card title, lg for a section, 2xl for a big number.
@OpenUIName("Title")
@OpenUIComponent
struct OIUTitle: View {
    var text: String
    var size: OIUTitleSize?
    var color: OIUColor?

    var body: some View {
        TextLeaf(props: TextLeafProps(kind: .title, text: text, titleSize: size, color: color))
    }
}

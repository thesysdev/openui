// Caption: upstream's lib/Caption over components/Caption: 12/1.6, muted
// unless it has a colour.
import OpenUI
import SwiftUI

/// Small secondary text.
@OpenUIName("Caption")
@OpenUIComponent
struct OIUCaption: View {
    var text: String
    var color: OIUColor?

    var body: some View {
        TextLeaf(props: TextLeafProps(kind: .caption, text: text, color: color))
    }
}

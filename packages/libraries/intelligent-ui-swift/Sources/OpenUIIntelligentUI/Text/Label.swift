// Label: upstream's lib/Label over react-components' Label: 16/1.5 at weight
// 440 (420 in dark mode), its text verbatim.
import OpenUI
import SwiftUI

/// Field or group label.
@OpenUIName("Label")
@OpenUIComponent
struct OIULabel: View {
    var text: String

    var body: some View {
        TextLeaf(props: TextLeafProps(kind: .label, text: text))
    }
}

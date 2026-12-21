// Divider: upstream's lib/Divider, react-components' Separator.
import OpenUI
import SwiftUI

/// A thin horizontal rule between blocks.
@OpenUIName("Divider")
@OpenUIComponent
struct OIUDivider: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        IntelligentTheme.separator(scheme).color
            .frame(minHeight: 0, idealHeight: 1, maxHeight: 1)
            .alignmentGuide(.flexContentHeight) { _ in 0 }
    }
}

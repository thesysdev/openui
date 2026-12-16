// Spacer: upstream's lib/Spacer. Its parent Row gives it `flex: 1`.
import OpenUI
import SwiftUI

/// Fills the free space in a Row.
@OpenUIName("Spacer")
@OpenUIComponent
struct OIUSpacer: View {
    var body: some View {
        SwiftUI.Color.clear.frame(idealWidth: 0, idealHeight: 0).accessibilityHidden(true)
    }
}

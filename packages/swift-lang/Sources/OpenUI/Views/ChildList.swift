// How one child entry draws (OpenUIChildren lays them out), and the environment its parent sets.
import SwiftUI

/// One entry: the component, or the scalar as body text.
struct ChildEntryView: View {
    let entry: OpenUIEntry
    @Environment(\.openUIColors) private var colors

    var body: some View {
        switch entry {
        case .child(let child):
            child
        case .scalar(let value):
            let text = value.displayString
            Text(verbatim: text.collapsingWhitespace)
                .font(OpenUIMetrics.body(16))
                .foregroundStyle(colors.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
                .openUIWordMinWidth(text, size: 16)
        }
    }
}

extension EnvironmentValues {
    /// Set by a parent for its direct children: true in a stretching column. Most components
    /// fill their width anyway; a Button only widens when this is true.
    @Entry public var openUIStretchesToWidth = false
}

extension StringProtocol {
    /// CSS `white-space: normal`: runs of spaces, tabs and newlines show as one space, and none
    /// at either end.
    var collapsingWhitespace: String {
        split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }
}

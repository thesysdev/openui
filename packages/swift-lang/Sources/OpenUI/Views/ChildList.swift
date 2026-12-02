// How one child entry draws (OpenUIChildren lays them out), and the environment its parent sets.
import SwiftUI

/// One entry: the component, or the scalar as body text.
struct ChildEntryView: View {
    let entry: OpenUIEntry

    var body: some View {
        switch entry {
        case .child(let child):
            child
        case .scalar(let value):
            Text(verbatim: value.displayString.collapsingWhitespace)
        }
    }
}

extension StringProtocol {
    /// CSS `white-space: normal`: runs of spaces, tabs and newlines show as one space, and none
    /// at either end.
    var collapsingWhitespace: String {
        split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }
}

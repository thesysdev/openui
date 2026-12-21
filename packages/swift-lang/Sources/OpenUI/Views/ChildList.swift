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
            switch value.kind {
            case .string, .number, .bool: Text(verbatim: value.displayString.collapsingWhitespace)
            // null and a plain object draw nothing; a nested array draws its items in place.
            default: OpenUIRender(value)
            }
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

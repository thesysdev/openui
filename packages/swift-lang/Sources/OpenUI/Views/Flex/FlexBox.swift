// The flex container behind Stack and Card (CSS flexbox with react-ui's maps): a column, or a row
// that may wrap and distribute its free space.
import SwiftUI

/// The flex container behind Stack and Card (public for component libraries): a column, or a row
/// that may wrap and share its free space. Children marked `OpenUIFlexGrow` grow in a row.
public struct OpenUIFlexBox: View {
    let entries: [OpenUIEntry]
    let row: Bool
    let gap: CGFloat
    /// start, center, end, stretch or baseline; nil or any other value is stretch.
    let align: String?
    /// start, center, end, between, around or evenly; nil or any other value is start.
    let justify: String?
    let wrap: Bool

    /// - `entries`: the children (`context.entries("children")`).
    /// - `row`: a row (CSS `flex-direction: row`), else a column.
    /// - `gap`: points between children (`context.theme.spacing.gap(...)`).
    /// - `align`: start, center, end, stretch or baseline (nil: stretch).
    /// - `justify`: start, center, end, between, around or evenly (nil: start).
    /// - `wrap`: a row wraps onto new lines.
    public init(entries: [OpenUIEntry], row: Bool, gap: CGFloat, align: String?, justify: String?, wrap: Bool) {
        self.entries = entries; self.row = row; self.gap = gap; self.align = align; self.justify = justify; self.wrap = wrap
    }

    public var body: some View {
        // One container whose layout changes (AnyLayout), so a prop that streams in (`"ro"` ->
        // `"row"`) relayouts the children instead of remounting them.
        // react-ui maps align and justify through lookup tables: an unknown (or partial) value
        // sets no CSS, which leaves the defaults stretch and start.
        let align = ["start", "center", "end", "stretch", "baseline"].contains(align) ? align! : "stretch"
        let layout = row
            ? AnyLayout(OpenUIFlowLayout(gap: gap, justify: justify ?? "start", align: align, wrap: wrap))
            : AnyLayout(OpenUIColumnLayout(gap: gap, align: align))
        layout {
            // In a column, `align-items: stretch` widens each child to the column's width.
            OpenUIChildren(entries, stretch: !row && align == "stretch")
        }
    }
}

// react-ui's type and control metrics (openui-defaults.scss, input.scss), in points. Colours are in
// OpenUITheme.swift.
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

/// react-ui's type and control metrics, for component libraries: Dynamic Type scaled fonts and
/// the text-field widths. Colours, spacing and radii are in `OpenUITheme`.
public enum OpenUIMetrics {
    /// A point size scaled for the user's text size (Dynamic Type); unchanged at the default size.
    /// Every text view asks this on every body run: the metrics object is made once (it reads
    /// the current text size on each `scaledValue`, so Dynamic Type changes still apply).
    public static func scaled(_ size: CGFloat) -> CGFloat {
        #if canImport(UIKit)
        return bodyMetrics.scaledValue(for: size)
        #else
        return size
        #endif
    }

    #if canImport(UIKit)
    private static let bodyMetrics = UIFontMetrics(forTextStyle: .body)
    #endif

    // Body text: 400 weight; "heavy" is 560, between medium and semibold.
    public static let heavy = Font.Weight.semibold
    /// The body font at `size` points (scaled), 400 weight or `heavy`.
    public static func body(_ size: CGFloat, heavy isHeavy: Bool = false) -> Font {
        .system(size: scaled(size), weight: isHeavy ? heavy : .regular)
    }
    public static var heading: Font { .system(size: scaled(18), weight: .semibold) }
    public static var headingSmall: Font { .system(size: scaled(16), weight: .semibold) }

    /// A text field's width in a row (a browser's default input width, border and padding
    /// included); in a column it fills the width (`width: 100%`).
    public static let inputIdealWidth: CGFloat = 174
    /// Its min-content width: padding and border only (a browser input is compressible).
    public static let inputMinWidth: CGFloat = 24
}

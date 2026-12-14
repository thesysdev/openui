// SvgText: upstream's lib/Svg/SvgText.tsx. A label in the system font (for
// upstream's Inter) at upstream's weights, its baseline on y.
import OpenUI
import SwiftUI

/// Which end of an SvgText sits on x.
enum OIUSvgTextAnchor: String, OpenUIChoice {
    case start, middle, end
}

/// An SvgText's weight word.
enum OIUSvgTextWeight: String, OpenUIChoice {
    case normal, medium, semibold
}

/// A text label at x, y; anchor sets which end sits on x.
@OpenUIName("SvgText")
@OpenUIComponent
struct OIUSvgText: View, SvgShapeComponent {
    var text: String
    var x: Double
    var y: Double
    var size: Double?
    var fill: OIUColor?
    var anchor: OIUSvgTextAnchor?
    var weight: OIUSvgTextWeight?

    var svgShape: SvgShape {
        let weight: CGFloat = switch weight {
        case .semibold: 640
        case .medium: 560
        case .normal, nil: 440
        }
        let size = SvgAttributes.number(size) ?? 12
        // `fg(props.fill) ?? "currentColor"`: unlike a shape's paint, a
        // refused fill gives the drawing's colour. `none` paints nothing.
        let paint: SvgPaint? = switch ColorValue.foreground(fill) {
        case nil: .current
        case let .css(text)? where SvgShape.isNone(text): nil
        case let color?: .color(color)
        }
        let label = SvgLabel(
            text: Self.collapsed(text),
            position: CGPoint(x: SvgGeometry.coordinate(x), y: SvgGeometry.coordinate(y)),
            // A negative font size is invalid and ignored; this drawing then uses 12.
            size: CGFloat(size < 0 ? 12 : size),
            weight: weight,
            anchor: anchor ?? .start)
        return SvgShape(geometry: .text(label), fill: paint, stroke: nil, strokeWidth: 1, opacity: nil)
    }

    /// The text as SVG lays it out: runs of spaces, tabs and line breaks
    /// become one space, and the ends are trimmed.
    static func collapsed(_ text: String) -> String {
        text.unicodeScalars.split { " \t\n\r\u{0c}".unicodeScalars.contains($0) }
            .map { String(String.UnicodeScalarView($0)) }.joined(separator: " ")
    }

    var body: some View { StandaloneSvg(.shape(svgShape)) }
}

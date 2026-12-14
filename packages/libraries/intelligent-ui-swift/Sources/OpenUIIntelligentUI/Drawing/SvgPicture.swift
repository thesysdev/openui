// What an Svg draws, read from its shapes' typed props by upstream's rules
// (lib/Svg/*.tsx): each shape's geometry and paint after SvgAttributes'
// checks, and each group's transform and opacity.
import CoreGraphics

/// A paint a shape's props give it, resolved against the theme when drawn.
enum SvgPaint: Equatable {
    /// `currentColor`: the drawing's colour, ink.
    case current
    /// A Color that passed upstream's guard. CSS that names no colour is an
    /// invalid attribute to a browser, so the inherited paint applies.
    case color(ColorValue)
}

/// One shape, ready to paint.
struct SvgShape {
    enum Geometry {
        case path(CGPath)
        case text(SvgLabel)
    }

    let geometry: Geometry
    let fill: SvgPaint?
    let stroke: SvgPaint?
    /// SVG's initial stroke width is 1; a negative width is invalid, so 1 too.
    let strokeWidth: CGFloat
    let opacity: Double?
}

/// An SvgText's label.
struct SvgLabel: Equatable {
    let text: String
    let position: CGPoint
    let size: CGFloat
    /// A CSS font weight.
    let weight: CGFloat
    let anchor: OIUSvgTextAnchor
}

/// A drawing's contents: shapes and groups in paint order. A group holds
/// shapes only (G's children are shapes in the spec), so it nests once.
enum SvgItem {
    case shape(SvgShape)
    case group(transform: CGAffineTransform?, opacity: Double?, shapes: [SvgShape])
}

/// A shape component: what it paints, inside an Svg or on its own.
@MainActor
protocol SvgShapeComponent {
    var svgShape: SvgShape { get }
}

extension SvgShape {
    /// `paintAttrs(props, filled)`: a filled shape defaults to the drawing's
    /// colour unless it has only a stroke; an unfilled one strokes in it,
    /// 2 wide. Caps and joins are round.
    init(path: CGPath, filled: Bool, fill: OIUColor?, stroke: OIUColor?, strokeWidth: Double?, opacity: Double?) {
        let fillPaint: SvgPaint? = if let fill {
            Self.given(fill)
        } else {
            filled && stroke == nil ? .current : nil
        }
        let strokePaint: SvgPaint? = if let stroke {
            Self.given(stroke)
        } else {
            filled ? nil : .current
        }
        let width = SvgAttributes.number(strokeWidth) ?? (filled ? 1 : 2)
        self.init(geometry: .path(path), fill: fillPaint, stroke: strokePaint,
                  strokeWidth: width < 0 ? 1 : CGFloat(width), opacity: SvgAttributes.opacity(opacity))
    }

    /// A paint prop that was given: `fg(value)`, where a refused value and
    /// CSS `none` (any ASCII case) both paint nothing.
    static func given(_ value: OIUColor) -> SvgPaint? {
        guard let color = ColorValue.foreground(value) else { return nil }
        if case let .css(text) = color, isNone(text) { return nil }
        return .color(color)
    }

    static func isNone(_ css: String) -> Bool {
        String(String.UnicodeScalarView(css.unicodeScalars.map(ASCII.lowercased))) == "none"
    }
}

/// The geometry the shapes share.
enum SvgGeometry {
    /// A coordinate: a finite number, else SVG's 0.
    static func coordinate(_ value: Double) -> CGFloat { CGFloat(SvgAttributes.number(value) ?? 0) }

    /// A size: a finite, non-negative number, else 0.
    static func size(_ value: Double) -> CGFloat { max(0, coordinate(value)) }

    static func ellipse(center: CGPoint, rx: CGFloat, ry: CGFloat) -> CGPath {
        // SVG draws nothing for a zero radius, not even a stroke.
        guard rx > 0, ry > 0 else { return CGMutablePath() }
        return CGPath(ellipseIn: CGRect(x: center.x - rx, y: center.y - ry, width: 2 * rx, height: 2 * ry), transform: nil)
    }

    static func rect(x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat, rx: CGFloat?) -> CGPath {
        guard width > 0, height > 0 else { return CGMutablePath() }
        let frame = CGRect(x: x, y: y, width: width, height: height)
        // A negative rx is invalid and ignored; ry follows rx; both stop at half the side.
        let corner = max(0, rx ?? 0)
        let cornerX = min(corner, width / 2), cornerY = min(corner, height / 2)
        guard cornerX > 0, cornerY > 0 else { return CGPath(rect: frame, transform: nil) }
        return CGPath(roundedRect: frame, cornerWidth: cornerX, cornerHeight: cornerY, transform: nil)
    }

    static func line(from start: CGPoint, to end: CGPoint) -> CGPath {
        let path = CGMutablePath()
        path.move(to: start)
        path.addLine(to: end)
        return path
    }

    /// A Polyline's or Polygon's points that upstream sends, as a browser
    /// draws them.
    static func points(_ text: String, closed: Bool) -> CGPath {
        let points = SvgAttributes.points(text).map(SvgAttributes.pointList) ?? []
        let path = CGMutablePath()
        if let first = points.first {
            path.move(to: first)
            for point in points.dropFirst() { path.addLine(to: point) }
            if closed { path.closeSubpath() }
        }
        return path
    }
}

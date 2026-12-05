// Ellipse: upstream's lib/Svg/Ellipse.tsx.
import OpenUI
import SwiftUI

/// fill defaults to the text color; with only a stroke it stays unfilled.
@OpenUIName("Ellipse")
@OpenUIComponent
struct OIUEllipse: View, SvgShapeComponent {
    var cx: Double
    var cy: Double
    var rx: Double
    var ry: Double
    var fill: OIUColor?
    var stroke: OIUColor?
    var strokeWidth: Double?
    var opacity: Double?

    var svgShape: SvgShape {
        let center = CGPoint(x: SvgGeometry.coordinate(cx), y: SvgGeometry.coordinate(cy))
        return SvgShape(path: SvgGeometry.ellipse(center: center, rx: SvgGeometry.size(rx), ry: SvgGeometry.size(ry)),
                        filled: true, fill: fill, stroke: stroke, strokeWidth: strokeWidth, opacity: opacity)
    }

    var body: some View { StandaloneSvg(.shape(svgShape)) }
}

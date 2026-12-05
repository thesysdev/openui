// Polyline: upstream's lib/Svg/Polyline.tsx.
import OpenUI
import SwiftUI

/// points like "0,0 10,5 20,0".
@OpenUIName("Polyline")
@OpenUIComponent
struct OIUPolyline: View, SvgShapeComponent {
    var points: String
    var fill: OIUColor?
    var stroke: OIUColor?
    var strokeWidth: Double?
    var opacity: Double?

    var svgShape: SvgShape {
        SvgShape(path: SvgGeometry.points(points, closed: false), filled: false, fill: fill, stroke: stroke,
                 strokeWidth: strokeWidth, opacity: opacity)
    }

    var body: some View { StandaloneSvg(.shape(svgShape)) }
}

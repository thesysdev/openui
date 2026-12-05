// Polygon: upstream's lib/Svg/Polygon.tsx.
import OpenUI
import SwiftUI

/// Closed shape; points like "0,0 10,5 20,0". fill defaults to the text color; with only a stroke it stays unfilled.
@OpenUIName("Polygon")
@OpenUIComponent
struct OIUPolygon: View, SvgShapeComponent {
    var points: String
    var fill: OIUColor?
    var stroke: OIUColor?
    var strokeWidth: Double?
    var opacity: Double?

    var svgShape: SvgShape {
        SvgShape(path: SvgGeometry.points(points, closed: true), filled: true, fill: fill, stroke: stroke,
                 strokeWidth: strokeWidth, opacity: opacity)
    }

    var body: some View { StandaloneSvg(.shape(svgShape)) }
}

// Circle: upstream's lib/Svg/Circle.tsx.
import OpenUI
import SwiftUI

/// fill defaults to the text color; with only a stroke it stays unfilled.
@OpenUIName("Circle")
@OpenUIComponent
struct OIUCircle: View, SvgShapeComponent {
    var cx: Double
    var cy: Double
    var r: Double
    var fill: OIUColor?
    var stroke: OIUColor?
    var strokeWidth: Double?
    var opacity: Double?

    var svgShape: SvgShape {
        let r = SvgGeometry.size(r)
        let center = CGPoint(x: SvgGeometry.coordinate(cx), y: SvgGeometry.coordinate(cy))
        return SvgShape(path: SvgGeometry.ellipse(center: center, rx: r, ry: r), filled: true,
                        fill: fill, stroke: stroke, strokeWidth: strokeWidth, opacity: opacity)
    }

    var body: some View { StandaloneSvg(.shape(svgShape)) }
}

// Line: upstream's lib/Svg/Line.tsx.
import OpenUI
import SwiftUI

/// Stroked in the text color, 2 wide, unless stroke and strokeWidth are set.
@OpenUIName("Line")
@OpenUIComponent
struct OIULine: View, SvgShapeComponent {
    var x1: Double
    var y1: Double
    var x2: Double
    var y2: Double
    var stroke: OIUColor?
    var strokeWidth: Double?
    var opacity: Double?

    var svgShape: SvgShape {
        let path = SvgGeometry.line(from: CGPoint(x: SvgGeometry.coordinate(x1), y: SvgGeometry.coordinate(y1)),
                                    to: CGPoint(x: SvgGeometry.coordinate(x2), y: SvgGeometry.coordinate(y2)))
        return SvgShape(path: path, filled: false, fill: nil, stroke: stroke, strokeWidth: strokeWidth, opacity: opacity)
    }

    var body: some View { StandaloneSvg(.shape(svgShape)) }
}

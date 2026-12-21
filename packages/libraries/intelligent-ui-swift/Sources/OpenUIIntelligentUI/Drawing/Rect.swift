// Rect: upstream's lib/Svg/Rect.tsx.
import OpenUI
import SwiftUI

/// rx rounds the corners; fill defaults to the text color, and with only a stroke it stays unfilled.
@OpenUIName("Rect")
@OpenUIComponent
struct OIURect: View, SvgShapeComponent {
    var x: Double
    var y: Double
    var width: Double
    var height: Double
    var fill: OIUColor?
    var stroke: OIUColor?
    var strokeWidth: Double?
    var opacity: Double?
    var rx: Double?

    var svgShape: SvgShape {
        let path = SvgGeometry.rect(x: SvgGeometry.coordinate(x), y: SvgGeometry.coordinate(y),
                                    width: SvgGeometry.size(width), height: SvgGeometry.size(height),
                                    rx: SvgAttributes.number(rx).map { CGFloat($0) })
        return SvgShape(path: path, filled: true, fill: fill, stroke: stroke, strokeWidth: strokeWidth, opacity: opacity)
    }

    var body: some View { StandaloneSvg(.shape(svgShape)) }
}

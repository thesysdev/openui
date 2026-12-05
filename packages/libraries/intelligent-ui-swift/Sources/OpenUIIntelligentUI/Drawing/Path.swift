// Path: upstream's lib/Svg/Path.tsx. Its data goes through upstream's
// whitelist, length cap and `complete` check (SvgAttributes.pathData), then
// draws as a browser reads it, up to its first error (LucidePath, shared
// with Icon's artwork reader).
import OpenUI
import SwiftUI

/// d is SVG path data only (M, L, C, A, Z...), else nothing draws; unfilled unless fill is set.
@OpenUIName("Path")
@OpenUIComponent
struct OIUPath: View, SvgShapeComponent {
    var d: String
    var fill: OIUColor?
    var stroke: OIUColor?
    var strokeWidth: Double?
    var opacity: Double?

    var svgShape: SvgShape {
        let path = SvgAttributes.pathData(d).map(LucidePath.readUpToError) ?? CGMutablePath()
        return SvgShape(path: path, filled: fill != nil, fill: fill, stroke: stroke, strokeWidth: strokeWidth,
                        opacity: opacity)
    }

    var body: some View { StandaloneSvg(.shape(svgShape)) }
}

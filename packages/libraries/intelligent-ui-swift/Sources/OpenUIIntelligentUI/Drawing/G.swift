// G: upstream's lib/Svg/G.tsx. A group of shapes with a checked transform
// and a clamped opacity, painted by its Svg.
import OpenUI
import SwiftUI

/// What a G holds: the shapes, in prompt order (upstream's `shapes`).
@OpenUIModel
enum OIUShape {
    case circle(OIUCircle)
    case ellipse(OIUEllipse)
    case rect(OIURect)
    case line(OIULine)
    case path(OIUPath)
    case polyline(OIUPolyline)
    case polygon(OIUPolygon)
    case svgText(OIUSvgText)

    /// The shape component the case holds.
    @MainActor var component: any SvgShapeComponent {
        switch self {
        case let .circle(shape): shape
        case let .ellipse(shape): shape
        case let .rect(shape): shape
        case let .line(shape): shape
        case let .path(shape): shape
        case let .polyline(shape): shape
        case let .polygon(shape): shape
        case let .svgText(shape): shape
        }
    }
}

/// Group; transform like "rotate(30 50 50)" or "translate(10 0)"; one with the wrong number of arguments is dropped.
@OpenUIName("G")
@OpenUIComponent
struct OIUG: View {
    var children: [OIUShape]
    var transform: String?
    var opacity: Double?

    /// The group as its Svg paints it. A transform upstream drops, or one a
    /// browser cannot read, leaves the group untransformed.
    var svgItem: SvgItem {
        .group(transform: SvgAttributes.transform(transform), opacity: SvgAttributes.opacity(opacity),
               shapes: children.map(\.component.svgShape))
    }

    var body: some View { StandaloneSvg(svgItem) }
}

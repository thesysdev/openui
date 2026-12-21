// Svg: upstream's lib/Svg/Svg.tsx over components/Svg. Its shapes and groups
// are parts: the drawing reads their props and paints them in one Canvas
// (SvgRenderer.swift), scaled to the viewBox.
import OpenUI
import SwiftUI

/// What an Svg holds: the shapes and G (upstream's `DRAWABLE`).
@OpenUIModel
enum OIUDrawable {
    case circle(OIUCircle)
    case ellipse(OIUEllipse)
    case rect(OIURect)
    case line(OIULine)
    case path(OIUPath)
    case polyline(OIUPolyline)
    case polygon(OIUPolygon)
    case svgText(OIUSvgText)
    case g(OIUG)

    /// The item the drawing paints.
    @MainActor var svgItem: SvgItem {
        switch self {
        case let .circle(shape): .shape(shape.svgShape)
        case let .ellipse(shape): .shape(shape.svgShape)
        case let .rect(shape): .shape(shape.svgShape)
        case let .line(shape): .shape(shape.svgShape)
        case let .path(shape): .shape(shape.svgShape)
        case let .polyline(shape): .shape(shape.svgShape)
        case let .polygon(shape): .shape(shape.svgShape)
        case let .svgText(shape): .shape(shape.svgShape)
        case let .g(group): group.svgItem
        }
    }
}

/// A drawing for steps, parts, mechanisms, diagrams and layouts. Scales to its width; its shapes take expressions, so state can move them. label says in a few words what it shows, for screen readers: always give one.
@OpenUIName("Svg")
@OpenUIComponent
struct OIUSvg: View {
    var children: [OIUDrawable]
    var viewBox: String
    var label: String?
    var width: OIULength?
    var height: OIULength?

    var body: some View {
        SvgView(viewBox: SvgAttributes.viewBox(viewBox),
                width: width.map { .given(Length($0)) } ?? .absent,
                height: Length(height),
                label: label,
                items: children.map(\.svgItem))
    }
}

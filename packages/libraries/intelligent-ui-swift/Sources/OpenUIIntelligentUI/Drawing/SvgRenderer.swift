// A drawing, painted with Canvas as upstream's components/Svg draws it: the
// viewBox scaled to fit ("xMidYMid meet") and centred, in the ink colour; a
// drawing without a width fills its column up to 1.5x its viewBox width (at
// least 280pt). A shape or G outside an Svg draws in its own 160pt drawing
// on the 0 to 100 grid (`standalone.tsx`).
import CoreText
import SwiftUI

/// A shape or G placed outside an Svg.
struct StandaloneSvg: View {
    let item: SvgItem

    init(_ item: SvgItem) { self.item = item }

    var body: some View {
        SvgView(viewBox: .hundred, width: .given(.points(160)), height: nil, label: nil, items: [item])
    }
}

struct SvgView: View {
    /// A drawing's width prop: absent, or given, when a value upstream's
    /// `size` drops leaves the width auto.
    enum Width: Equatable {
        case absent
        case given(Length?)
    }

    let viewBox: SvgAttributes.ViewBox
    let width: Width
    let height: Length?
    let label: String?
    let items: [SvgItem]
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.intelligentViewport) private var viewport

    var body: some View {
        let label = JSWhitespace.trim(label ?? "")
        let frame = SvgFrame(viewBox: viewBox, width: width, height: height, viewport: viewport)
        frame {
            // The canvas spans the width the drawing is offered, so shapes
            // past the viewBox's sides still show there (`overflow: visible`).
            Canvas { context, size in
                let drawing = frame.drawingSize(in: size.width)
                context.translateBy(x: (size.width - drawing.width) / 2, y: 0)
                SvgRenderer(theme: theme).draw(items, viewBox: viewBox.box, in: &context, size: drawing)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityHidden(label.isEmpty)
        .accessibilityAddTraits(.isImage)
        .accessibilityLabel(SwiftUI.Text(verbatim: label))
    }
}

/// Sizes a drawing as upstream's style does: `width: size(width) ?? "100%"`,
/// `max-width` 100% (or the viewBox cap when there is no width),
/// `height: auto` from the viewBox's ratio unless a height is set, centred
/// by `margin-inline: auto` in the space it is offered. The frame takes that
/// whole width; the drawing is centred in it.
struct SvgFrame: Layout {
    let viewBox: SvgAttributes.ViewBox
    let width: SvgView.Width
    let height: Length?
    let viewport: CGSize?

    /// CSS's width for a replaced element with no other size.
    private static let fallbackWidth: CGFloat = 300
    /// CSS's height for a replaced element with no size and no ratio.
    private static let fallbackHeight: CGFloat = 150
    /// The page's font size, for `em` lengths.
    private static let em: CGFloat = 16

    private func container(_ proposal: ProposedViewSize) -> CGFloat? {
        guard let width = proposal.width, width.isFinite else { return nil }
        return layoutPoints(width)
    }

    func drawingSize(in container: CGFloat?) -> CGSize {
        let w: CGFloat
        switch width {
        case .absent:
            let cap = viewBox.natural.flatMap { $0 > 0 ? max(280, CGFloat($0) * 1.5) : nil }
            w = min(container ?? cap ?? Self.fallbackWidth, cap ?? .infinity)
        case let .given(length):
            let resolved = length?.points(relativeTo: container, viewport: viewport, em: Self.em)
            w = min(resolved ?? container ?? Self.fallbackWidth, container ?? .infinity)
        }
        let ratio = viewBox.box.flatMap { $0.width > 0 && $0.height > 0 ? $0.height / $0.width : nil }
        // A percentage height has no definite column height to resolve against, so it is auto.
        let h = height?.points(relativeTo: nil, viewport: viewport, em: Self.em)
            ?? ratio.map { w * $0 } ?? Self.fallbackHeight
        return CGSize(width: layoutPoints(w), height: layoutPoints(h))
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let container = container(proposal)
        let size = drawingSize(in: container)
        return CGSize(width: max(size.width, container ?? 0), height: size.height)
    }

    /// The canvas fills the frame; it finds the drawing inside by calling
    /// `drawingSize(in:)` with the frame's width, which gives the same size,
    /// since the frame is the drawing's width or the wider space offered.
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for subview in subviews {
            subview.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(bounds.size))
        }
    }
}

/// Paints a drawing's items into a Canvas.
@MainActor
struct SvgRenderer {
    let theme: IntelligentTheme

    /// The largest font size drawn; text larger than this draws at this size.
    static let largestFontSize: CGFloat = 4_096

    func draw(_ items: [SvgItem], viewBox: CGRect?, in context: inout GraphicsContext, size: CGSize) {
        if let box = viewBox {
            // A zero-sized viewBox disables rendering.
            guard box.width > 0, box.height > 0 else { return }
            let scale = min(size.width / box.width, size.height / box.height)
            context.translateBy(x: (size.width - box.width * scale) / 2 - box.minX * scale,
                                y: (size.height - box.height * scale) / 2 - box.minY * scale)
            context.scaleBy(x: scale, y: scale)
        }
        for item in items {
            switch item {
            case let .shape(shape):
                composited(opacity: shape.opacity, in: context) { draw(shape, in: &$0) }
            case let .group(transform, opacity, shapes):
                var group = context
                if let transform { group.concatenate(transform) }
                composited(opacity: opacity, in: group) { layer in
                    for shape in shapes {
                        composited(opacity: shape.opacity, in: layer) { draw(shape, in: &$0) }
                    }
                }
            }
        }
    }

    /// SVG's `opacity` applies to the element as one picture, so its fill
    /// and stroke (or a group's shapes) never show through each other.
    private func composited(opacity: Double?, in context: GraphicsContext, _ body: (inout GraphicsContext) -> Void) {
        var context = context
        guard let opacity, opacity < 1 else { return body(&context) }
        context.opacity = opacity
        context.drawLayer { layer in body(&layer) }
    }

    /// A paint's colour. CSS that names no colour leaves the inherited
    /// paint: black for a fill (SVG's initial fill), none for a stroke.
    private func color(_ paint: SvgPaint?, invalid: ThemeColor?) -> ThemeColor? {
        switch paint {
        case nil: return nil
        case .current: return theme.ink
        case let .color(value):
            switch theme.paint(value) {
            case let .color(color)?: return color
            case .currentColor?: return theme.ink
            case nil: return invalid
            }
        }
    }

    private func draw(_ shape: SvgShape, in context: inout GraphicsContext) {
        switch shape.geometry {
        case let .path(cgPath):
            let path = Path(cgPath)
            if let fill = color(shape.fill, invalid: .hex(0x000000)) {
                context.fill(path, with: .color(fill.color))
            }
            if shape.strokeWidth > 0, let stroke = color(shape.stroke, invalid: nil) {
                context.stroke(path, with: .color(stroke.color),
                               style: StrokeStyle(lineWidth: shape.strokeWidth, lineCap: .round, lineJoin: .round))
            }
        case let .text(label):
            guard label.size > 0, !label.text.isEmpty,
                  let fill = color(shape.fill, invalid: .hex(0x000000)) else { return }
            Self.draw(label, color: fill, in: context)
        }
    }

    /// A label set with CoreText: its advance width places the anchor and
    /// its baseline sits on y, as SVG's `text` places it.
    private static func draw(_ label: SvgLabel, color: ThemeColor, in context: GraphicsContext) {
        let font = layoutPlatformFont(size: min(label.size, largestFontSize), weight: label.weight)
        let attributes: [NSAttributedString.Key: Any] = [
            NSAttributedString.Key(kCTFontAttributeName as String): font,
            NSAttributedString.Key(kCTForegroundColorAttributeName as String): color.cgColor,
        ]
        let line = CTLineCreateWithAttributedString(NSAttributedString(string: label.text, attributes: attributes))
        let width = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))
        let x = switch label.anchor {
        case .start: label.position.x
        case .middle: label.position.x - width / 2
        case .end: label.position.x - width
        }
        context.withCGContext { cg in
            // The canvas runs top down; CoreText sets glyphs bottom up.
            cg.textMatrix = CGAffineTransform(scaleX: 1, y: -1)
            cg.textPosition = CGPoint(x: x, y: label.position.y)
            CTLineDraw(line, cg)
        }
    }
}

extension ThemeColor {
    /// The colour for CoreGraphics, in extended sRGB.
    var cgColor: CGColor {
        CGColor(colorSpace: CGColorSpace(name: CGColorSpace.extendedSRGB) ?? CGColorSpaceCreateDeviceRGB(),
                components: [red, green, blue, alpha]) ?? CGColor(gray: 0, alpha: alpha)
    }
}

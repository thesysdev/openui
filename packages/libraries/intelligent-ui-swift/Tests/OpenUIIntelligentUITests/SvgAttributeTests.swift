// Upstream's attribute checks for Svg and its shapes (lib/Svg/helpers.ts,
// Path.tsx, G.tsx, components/Svg/Svg.tsx), then what a browser reads from
// what they pass, and each shape's paint. No drawing: these need no screen.
// Ported from openui-rs's SvgAttributeTests; the values arrive typed here,
// so the cases that fed a shape a value of another type are gone.
import CoreGraphics
import OpenUI
@testable import OpenUIIntelligentUI
import Testing

@MainActor struct SvgAttributeTests {
    // MARK: Path data

    @Test(arguments: [
        "", "   ", "M0 0", "M 10 10 L 20 20", "M10,10l5,5h3v-2z", "M0 0 C 1 2 3 4 5 6 S 7 8 9 10",
        "M0 0 Q 1 2 3 4 T 5 6", "M2 2 A 18 18 0 0 1 24 24", "M 0 0 A 1 1 0 01 240 98", "M1e2 2E-1 l.5.5",
        "M0 0 L 1 1 Z", "z", "M 0 0 L 10 10 L 20 0 Z M 5 5 L 6 6", "M+1-2", "M 1. 2.5",
    ])
    func pathDataUpstreamAcceptsIsKept(_ d: String) {
        #expect(SvgAttributes.pathData(d) == d)
    }

    @Test(arguments: [
        // Not path data at all.
        "M 0 0 X 5 5", "M0 0 L 1 1;", "url(#a)", "M 0 0 L 1 1 <script>",
        // The last command cut off mid-stream.
        "M", "M 10", "M 10 10 L 20", "M2 2 A 18 18 0 0 1 24", "M 0 0 C 1 2 3 4 5", "M 0 0 Z 1",
        "M 0 0 L 1 1.", "M 0 0 L 1 1e", "M 0 0 L 1 -", "M 0 0 L 1 +", "M 0 0 A 1 1 0 2 1 4 4",
        "M 0 0 L ..", "M 0 0 L 1 1 L", "M 1. 2.",
    ])
    func pathDataUpstreamRejectsIsDropped(_ d: String) {
        #expect(SvgAttributes.pathData(d) == nil)
    }

    @Test func pathDataAtOrOverTheLengthCapIsDropped() {
        let underCap = "M0 0" + String(repeating: " ", count: SvgAttributes.textLimit - 5)
        #expect(SvgAttributes.pathData(underCap) == underCap)
        #expect(SvgAttributes.pathData(underCap + " ") == nil)
        #expect(SvgAttributes.pathData(nil) == nil)
    }

    @Test func acceptedPathDataDrawsUpToItsFirstError() {
        // A browser draws the segments before an error: here a stray number after Z.
        let path = LucidePath.readUpToError("M 0 0 L 10 0 L 10 10 Z 4 L 50 50")
        #expect(path.boundingBoxOfPath == CGRect(x: 0, y: 0, width: 10, height: 10))
        // Exponents and signs without separators are numbers.
        #expect(LucidePath.readUpToError("M1e1 0L2e1-1e1").boundingBoxOfPath == CGRect(x: 10, y: -10, width: 10, height: 10))
        // Arc flags may touch the next number.
        #expect(!LucidePath.readUpToError("M 0 0 A 10 10 0 0110 10").isEmpty)
        // Data that does not start with a moveto draws nothing.
        #expect(LucidePath.readUpToError("L 10 10 L 20 20").isEmpty)
        #expect(LucidePath.readUpToError("").isEmpty)
        // Only SVG's ASCII spaces separate numbers; a no-break space is an error.
        #expect(LucidePath.readUpToError("M 0 0 L\u{A0}9 9").boundingBoxOfPath.size == .zero)
    }

    // MARK: Points

    @Test func pointsUpstreamAcceptsReadAsPairsUpToTheFirstError() throws {
        #expect(SvgAttributes.pointList(try #require(SvgAttributes.points("0,0 10,5 20,0")))
            == [CGPoint(x: 0, y: 0), CGPoint(x: 10, y: 5), CGPoint(x: 20, y: 0)])
        // An odd last coordinate is dropped.
        #expect(SvgAttributes.pointList("1 2 3") == [CGPoint(x: 1, y: 2)])
        #expect(SvgAttributes.pointList("1e1,-2 .5.5") == [CGPoint(x: 10, y: -2), CGPoint(x: 0.5, y: 0.5)])
        // A token that is not a number ends the list.
        #expect(SvgAttributes.pointList("1 2 3 4 - 5 6") == [CGPoint(x: 1, y: 2), CGPoint(x: 3, y: 4)])
        #expect(SvgAttributes.pointList("").isEmpty)
    }

    @Test(arguments: ["0,0 a,b", "M 0 0", "1;2", "url(x)", "1 2\u{0}"])
    func pointsUpstreamRejectsAreDropped(_ text: String) {
        #expect(SvgAttributes.points(text) == nil)
    }

    @Test func repeatedOrLeadingCommasStopThePathAndThePoints() {
        // At most one comma between arguments.
        #expect(LucidePath.readUpToError("M 0 0 L 10,,10").boundingBoxOfPath.size == .zero)
        // None before the first command or right after a command letter.
        #expect(LucidePath.readUpToError(",M0 0 L10 10").isEmpty)
        #expect(LucidePath.readUpToError("M,0 0 L 5 5").isEmpty)
        #expect(LucidePath.readUpToError("M 0 0 L,5 5").boundingBoxOfPath.size == .zero)
        // A single comma, also after the last argument, is a separator.
        #expect(LucidePath.readUpToError("M 0,0, L 10,10,").boundingBoxOfPath == CGRect(x: 0, y: 0, width: 10, height: 10))
        #expect(SvgAttributes.pointList("0,0,,10,10") == [CGPoint(x: 0, y: 0)])
        #expect(SvgAttributes.pointList(",0 0 1 1").isEmpty)
        #expect(SvgAttributes.pointList("0,0, 1,1,") == [CGPoint(x: 0, y: 0), CGPoint(x: 1, y: 1)])
    }

    // MARK: Numbers and opacity

    @Test func numbersMustBeFiniteAndOpacityIsClamped() {
        #expect(SvgAttributes.number(3.5) == 3.5)
        #expect(SvgAttributes.number(.infinity) == nil)
        #expect(SvgAttributes.number(.nan) == nil)
        #expect(SvgAttributes.number(nil) == nil)
        #expect(SvgAttributes.opacity(2) == 1)
        #expect(SvgAttributes.opacity(-1) == 0)
        #expect(SvgAttributes.opacity(0.25) == 0.25)
        #expect(SvgAttributes.opacity(.nan) == nil)
    }

    // MARK: Transforms

    @Test func transformsUpstreamAcceptsComposeLikeSVG() throws {
        func point(_ transform: String, _ p: CGPoint) throws -> CGPoint {
            p.applying(try #require(SvgAttributes.transform(transform), "\(transform) was dropped"))
        }
        func near(_ a: CGPoint, _ b: CGPoint) -> Bool { abs(a.x - b.x) < 1e-9 && abs(a.y - b.y) < 1e-9 }
        #expect(try point("translate(10)", .zero) == CGPoint(x: 10, y: 0))
        #expect(try point("translate(10 5)", .zero) == CGPoint(x: 10, y: 5))
        #expect(try point(" translate( 10 , 5 ) ", .zero) == CGPoint(x: 10, y: 5))
        #expect(try point("scale(2)", CGPoint(x: 1, y: 1)) == CGPoint(x: 2, y: 2))
        #expect(try point("scale(2,3)", CGPoint(x: 1, y: 1)) == CGPoint(x: 2, y: 3))
        #expect(try near(point("rotate(90)", CGPoint(x: 1, y: 0)), CGPoint(x: 0, y: 1)))
        #expect(try near(point("rotate(90 50 50)", CGPoint(x: 60, y: 50)), CGPoint(x: 50, y: 60)))
        #expect(try near(point("skewX(45)", CGPoint(x: 0, y: 1)), CGPoint(x: 1, y: 1)))
        #expect(try near(point("skewY(45)", CGPoint(x: 1, y: 0)), CGPoint(x: 1, y: 1)))
        #expect(try point("matrix(1 0 0 1 7 8)", .zero) == CGPoint(x: 7, y: 8))
        // The rightmost function applies first, as SVG composes a list.
        #expect(try point("translate(10 0) scale(2)", CGPoint(x: 1, y: 0)) == CGPoint(x: 12, y: 0))
        #expect(try point("scale(2)translate(10 0)", CGPoint(x: 1, y: 0)) == CGPoint(x: 22, y: 0))
        #expect(try point("translate(1e1 -.5)", .zero) == CGPoint(x: 10, y: -0.5))
        // Upstream sends `value.trim()`, so no-break spaces around the value never reach the browser.
        #expect(SvgAttributes.transform("\u{A0}translate(3 4)\u{A0}") == CGAffineTransform(translationX: 3, y: 4))
        #expect(SvgAttributes.transform("translate(5.0)") == CGAffineTransform(translationX: 5, y: 0))
    }

    @Test(arguments: [
        // Wrong argument counts: state not set yet, as upstream's comment has it.
        "rotate( 90 80)", "translate()", "translate(1 2 3)", "scale(1 2 3)", "skewX(1 2)", "matrix(1 2 3 4 5)",
        // Functions upstream does not allow, or letter case it does not match.
        "perspective(5)", "Rotate(30)", "translate3d(1 2 3)",
        // Anything else in the value.
        "rotate(30);", "rotate(30), scale(2)", "rotate (30)", "rotate(30) x", "url(#a)", "", "   ",
        // Arguments that are not finite numbers to upstream, or not numbers to a browser.
        "rotate(Infinity)", "rotate(NaN)", "rotate(1e400)", "translate(0x10)", "rotate(30,)", "translate(1,,2)",
        "rotate(\u{A0}30)", "rotate(calc(30))", "translate(5.)", "translate(5e)",
        // Upstream splits arguments on spaces and commas only, so these are NaN to its Number().
        "translate(10-5)", "translate(1.5.5)", "translate(1 2-3)", "scale(.5.5)",
        // A composed matrix that overflows is not finite.
        "scale(1e300) scale(1e300)",
    ])
    func transformsUpstreamOrABrowserRejectsAreDropped(_ transform: String) {
        #expect(SvgAttributes.transform(transform) == nil)
    }

    @Test func transformsOverTheLengthCapAreDropped() {
        let atCap = "translate(1)" + String(repeating: " ", count: SvgAttributes.transformLimit - 12)
        #expect(SvgAttributes.transform(atCap) != nil)
        #expect(SvgAttributes.transform(atCap + " ") == nil)
    }

    // MARK: Numbers a browser fails

    @Test func aDotOrAnExponentNeedsADigitInStrictReads() {
        // Upstream's regex passes these; a browser fails the number at "5." or "5e".
        #expect(SvgAttributes.pathData("M 1. 2.5") == "M 1. 2.5")
        #expect(LucidePath.readUpToError("M 1. 2.5 L 9 9").isEmpty)
        #expect(LucidePath.readUpToError("M 0 0 L 5. 5").boundingBoxOfPath.size == .zero)
        #expect(SvgAttributes.pointList("0,0 5.,5 10,10") == [CGPoint(x: 0, y: 0)])
        #expect(SvgAttributes.viewBox("0 0 100. 100") == .init(box: nil, natural: 100))
        #expect(LucidePath.readUpToError("M 0 0 L 5 5e Z").boundingBoxOfPath.size == .zero)
        #expect(SvgAttributes.pointList("0 0 10 10e 20 20") == [CGPoint(x: 0, y: 0)])
        #expect(SvgAttributes.pointList("0 0 1e+1 2E-1") == [CGPoint(x: 0, y: 0), CGPoint(x: 10, y: 0.2)])
        // An "e" at the end or before "x" or "m" ends the number, as Blink and WebKit read it.
        #expect(LucidePath.readUpToError("M 0 0 L 5 5e").boundingBoxOfPath == CGRect(x: 0, y: 0, width: 5, height: 5))
        #expect(SvgAttributes.pointList("0 0 10 10e") == [CGPoint(x: 0, y: 0), CGPoint(x: 10, y: 10)])
        #expect(LucidePath.readUpToError("M0 0 L5 5em 9 9").boundingBoxOfPath == CGRect(x: 0, y: 0, width: 5, height: 5))
    }

    // MARK: viewBox

    @Test func viewBoxUpstreamAcceptsIsReadAndItsWidthCapsTheDrawing() {
        #expect(SvgAttributes.viewBox(" 0, 0 240 160 ") == .init(box: CGRect(x: 0, y: 0, width: 240, height: 160), natural: 240))
        #expect(SvgAttributes.viewBox("-10 -10 20 20").box == CGRect(x: -10, y: -10, width: 20, height: 20))
        // Zero size passes; it disables drawing.
        #expect(SvgAttributes.viewBox("0 0 0 10").box == CGRect(x: 0, y: 0, width: 0, height: 10))
    }

    @Test(arguments: ["", "0 0 240", "0 0 240 160 5", "0 0 1e2 100", "a b c d", "0;0;1;1", "0,,0,1,1"])
    func viewBoxUpstreamRejectsBecomesTheHundredGrid(_ text: String) {
        #expect(SvgAttributes.viewBox(text) == .hundred)
    }

    @Test func viewBoxUpstreamSendsButABrowserCannotReadIsIgnored() {
        // A negative size invalidates a viewBox; upstream's cap still reads the third field.
        #expect(SvgAttributes.viewBox("0 0 -240 160") == .init(box: nil, natural: -240))
        // "1-2" is two numbers to a browser, so this has five.
        #expect(SvgAttributes.viewBox("0 0 1-2 100") == .init(box: nil, natural: nil))
        #expect(SvgAttributes.viewBox("0 0 1.2.3 100") == .init(box: nil, natural: nil))
        #expect(SvgAttributes.viewBox("0\u{A0}0 240 160") == .init(box: nil, natural: 240))
    }

    // MARK: Paint

    private struct Paint: Equatable {
        var fill: SvgPaint?
        var stroke: SvgPaint?
        var width: CGFloat
        var opacity: Double?
    }

    private func paint(_ shape: some SvgShapeComponent) -> Paint {
        let shape = shape.svgShape
        return Paint(fill: shape.fill, stroke: shape.stroke, width: shape.strokeWidth, opacity: shape.opacity)
    }

    private func color(_ text: String) -> OIUColor { .value(text) }

    @Test func filledShapesDefaultToTheTextColourAndStayUnfilledWithOnlyAStroke() {
        let ink = SvgPaint.color(.token(.ink))
        #expect(paint(OIUCircle(cx: 5, cy: 5, r: 5)) == Paint(fill: .current, stroke: nil, width: 1))
        #expect(paint(OIUEllipse(cx: 5, cy: 5, rx: 5, ry: 3)) == Paint(fill: .current, stroke: nil, width: 1))
        #expect(paint(OIURect(x: 0, y: 0, width: 5, height: 5)) == Paint(fill: .current, stroke: nil, width: 1))
        #expect(paint(OIUPolygon(points: "0,0 5,0 5,5")) == Paint(fill: .current, stroke: nil, width: 1))
        #expect(paint(OIUCircle(cx: 5, cy: 5, r: 5, stroke: color("ink"))) == Paint(fill: nil, stroke: ink, width: 1))
        #expect(paint(OIUCircle(cx: 5, cy: 5, r: 5, fill: color("info"), stroke: color("ink"), strokeWidth: 3, opacity: 0.5))
            == Paint(fill: .color(.token(.info)), stroke: ink, width: 3, opacity: 0.5))
        // Path is filled only when fill is set; then a stroke is not added.
        #expect(paint(OIUPath(d: "M0 0 L5 5", fill: color("ink"))) == Paint(fill: ink, stroke: nil, width: 1))
    }

    @Test func unfilledShapesStrokeInTheTextColourTwoWide() {
        #expect(paint(OIULine(x1: 0, y1: 0, x2: 5, y2: 5)) == Paint(fill: nil, stroke: .current, width: 2))
        #expect(paint(OIUPolyline(points: "0,0 5,5")) == Paint(fill: nil, stroke: .current, width: 2))
        #expect(paint(OIUPath(d: "M0 0 L5 5")) == Paint(fill: nil, stroke: .current, width: 2))
        #expect(paint(OIULine(x1: 0, y1: 0, x2: 5, y2: 5, stroke: color("danger"), strokeWidth: 4))
            == Paint(fill: nil, stroke: .color(.token(.danger)), width: 4))
        // A negative width is invalid, so SVG's 1.
        #expect(paint(OIULine(x1: 0, y1: 0, x2: 5, y2: 5, strokeWidth: -3)) == Paint(fill: nil, stroke: .current, width: 1))
        #expect(paint(OIUPolyline(points: "0,0 5,5", fill: color("info")))
            == Paint(fill: .color(.token(.info)), stroke: .current, width: 2))
    }

    @Test func coloursUpstreamRefusesAndNonePaintNothing() {
        // A refused fill is none, a refused stroke is no stroke.
        #expect(paint(OIUCircle(cx: 5, cy: 5, r: 5, fill: color("url(#a)"))) == Paint(fill: nil, stroke: nil, width: 1))
        #expect(paint(OIUCircle(cx: 5, cy: 5, r: 5, fill: color("var(--x)"), stroke: color("red")))
            == Paint(fill: nil, stroke: .color(.css("red")), width: 1))
        #expect(paint(OIULine(x1: 0, y1: 0, x2: 5, y2: 5, stroke: color("attr(x)"))) == Paint(fill: nil, stroke: nil, width: 2))
        #expect(paint(OIURect(x: 0, y: 0, width: 5, height: 5, fill: color("#ff0000"), stroke: color("expression(1)")))
            == Paint(fill: .color(.css("#ff0000")), stroke: nil, width: 1))
        #expect(paint(OIUCircle(cx: 5, cy: 5, r: 5, fill: color("toString"))) == Paint(fill: nil, stroke: nil, width: 1))
        // CSS `none`, in any ASCII case.
        #expect(paint(OIUCircle(cx: 5, cy: 5, r: 5, fill: color("none"), stroke: color("#ff0000"), strokeWidth: 4))
            == Paint(fill: nil, stroke: .color(.css("#ff0000")), width: 4))
        #expect(paint(OIURect(x: 0, y: 0, width: 5, height: 5, fill: color(" NONE "), stroke: color("ink")))
            == Paint(fill: nil, stroke: .color(.token(.ink)), width: 1))
        #expect(paint(OIULine(x1: 0, y1: 0, x2: 5, y2: 5, stroke: color("None"))) == Paint(fill: nil, stroke: nil, width: 2))
    }

    @Test func svgTextReadsItsPropsWithUpstreamsDefaults() throws {
        func label(_ text: OIUSvgText) throws -> (SvgLabel, SvgPaint?) {
            let shape = text.svgShape
            guard case let .text(label) = shape.geometry else { throw CancellationError() }
            return (label, shape.fill)
        }
        let labels = try [
            OIUSvgText(text: "A  b\n c", x: 10, y: 20),
            OIUSvgText(text: "B", x: 1, y: 2, size: 18, fill: color("info"), anchor: .middle, weight: .semibold),
            OIUSvgText(text: "C", x: 0, y: 0, size: -4, anchor: .end, weight: .medium),
            OIUSvgText(text: "D", x: 0, y: 0, size: 12, fill: color("url(x)")),
            OIUSvgText(text: "E", x: .nan, y: 0, fill: color("none")),
        ].map(label)
        #expect(labels.map(\.0) == [
            SvgLabel(text: "A b c", position: CGPoint(x: 10, y: 20), size: 12, weight: 440, anchor: .start),
            SvgLabel(text: "B", position: CGPoint(x: 1, y: 2), size: 18, weight: 640, anchor: .middle),
            SvgLabel(text: "C", position: .zero, size: 12, weight: 560, anchor: .end),
            SvgLabel(text: "D", position: .zero, size: 12, weight: 440, anchor: .start),
            SvgLabel(text: "E", position: .zero, size: 12, weight: 440, anchor: .start),
        ])
        // Text's fill falls back to the drawing's colour when refused; `none` paints nothing.
        #expect(labels.map(\.1) == [.current, .color(.token(.info)), .current, .current, nil])
    }

    @Test func groupsKeepTheirTransformAndOpacityAndDropWhatUpstreamDrops() throws {
        let kept = OIUG(children: [.circle(OIUCircle(cx: 1, cy: 1, r: 1)), .rect(OIURect(x: 0, y: 0, width: 1, height: 1))],
                        transform: "translate(5 6)", opacity: 3)
        let dropped = OIUG(children: [.circle(OIUCircle(cx: 1, cy: 1, r: 1))], transform: "rotate(30 50)", opacity: -1)
        guard case let .group(transform, opacity, shapes) = kept.svgItem,
              case let .group(none, clamped, _) = dropped.svgItem else {
            Issue.record("Expected two groups")
            return
        }
        #expect(transform == CGAffineTransform(translationX: 5, y: 6))
        #expect(opacity == 1)
        #expect(shapes.count == 2)
        #expect(none == nil)
        #expect(clamped == 0)
    }

    // MARK: Robustness

    /// Random and mutated attribute text never crashes a check or a reader.
    @Test func randomAttributeTextNeverCrashes() {
        var generator = SplitMix64(seed: 0x5167)
        let alphabet = Array("MmLlHhVvCcSsQqTtAaZz0123456789 ,.eE+-()\u{A0}\tx;#rotatescl".unicodeScalars)
        let seeds = ["M 0 0 L 10 10 Z", "M2 2 A 18 18 0 0 1 24 24", "rotate(30 50 50)", "0 0 240 160", "0,0 10,5 20,0"]
        for round in 0..<4_000 {
            var scalars = Array(seeds[round % seeds.count].unicodeScalars)
            for _ in 0..<Int(generator.next() % 8) {
                let pick = alphabet[Int(generator.next() % UInt64(alphabet.count))]
                let at = Int(generator.next() % UInt64(scalars.count + 1))
                if generator.next() % 3 == 0, at < scalars.count { scalars.remove(at: at) } else { scalars.insert(pick, at: at) }
            }
            let text = String(String.UnicodeScalarView(scalars))
            if let d = SvgAttributes.pathData(text) { _ = LucidePath.readUpToError(d) }
            _ = LucidePath.readUpToError(text)
            if let points = SvgAttributes.points(text) { _ = SvgAttributes.pointList(points) }
            _ = SvgAttributes.pointList(text)
            _ = SvgAttributes.transform(text)
            _ = SvgAttributes.viewBox(text)
        }
    }
}

/// A small deterministic generator for the robustness sweep.
private struct SplitMix64 {
    private var state: UInt64
    init(seed: UInt64) { state = seed }
    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
}

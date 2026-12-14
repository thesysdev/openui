// Reads only the SVG primitives and path commands present in the bundled
// Lucide artwork. Model input can select artwork but never supplies SVG.
import Foundation
import SwiftUI

struct LucideShape {
    let path: Path
    let filled: Bool

    static func read(_ markup: String) -> [Self]? {
        // At the pinned release the longest glyph is 808 bytes.
        guard markup.utf8.prefix(1_025).count <= 1_024 else { return nil }
        let reader = LucideShapeReader()
        let parser = XMLParser(data: Data("<svg>\(markup)</svg>".utf8))
        parser.delegate = reader
        guard parser.parse(), !reader.shapes.isEmpty else { return nil }
        return reader.shapes
    }
}

private final class LucideShapeReader: NSObject, XMLParserDelegate {
    var shapes: [LucideShape] = []

    func parser(_ parser: XMLParser, didStartElement tag: String, namespaceURI: String?,
                qualifiedName: String?, attributes: [String: String]) {
        guard tag != "svg" else { return }
        guard let path = Self.path(tag, attributes), !path.isEmpty else {
            parser.abortParsing()
            return
        }
        shapes.append(LucideShape(path: Path(path), filled: attributes["fill"] == "currentColor"))
    }

    private static func path(_ tag: String, _ attributes: [String: String]) -> CGPath? {
        func number(_ key: String) -> CGFloat? {
            guard let text = attributes[key], let number = Double(text), number.isFinite else { return nil }
            return CGFloat(number)
        }

        switch tag {
        case "path":
            return attributes["d"].flatMap(LucidePath.read)
        case "line":
            guard let x1 = number("x1"), let y1 = number("y1"),
                  let x2 = number("x2"), let y2 = number("y2") else { return nil }
            let path = CGMutablePath()
            path.move(to: CGPoint(x: x1, y: y1))
            path.addLine(to: CGPoint(x: x2, y: y2))
            return path
        case "circle", "ellipse":
            guard let x = number("cx"), let y = number("cy"),
                  let rx = number(tag == "circle" ? "r" : "rx"),
                  let ry = number(tag == "circle" ? "r" : "ry") else { return nil }
            return CGPath(ellipseIn: CGRect(x: x - rx, y: y - ry, width: 2 * rx, height: 2 * ry), transform: nil)
        case "rect":
            guard let x = number("x"), let y = number("y"),
                  let width = number("width"), let height = number("height") else { return nil }
            let rect = CGRect(x: x, y: y, width: width, height: height)
            let rx = number("rx"), ry = number("ry")
            let cornerX = min(rx ?? ry ?? 0, width / 2), cornerY = min(ry ?? rx ?? 0, height / 2)
            if cornerX == 0 || cornerY == 0 { return CGPath(rect: rect, transform: nil) }
            return CGPath(roundedRect: rect, cornerWidth: cornerX, cornerHeight: cornerY, transform: nil)
        case "polygon", "polyline":
            guard let points = attributes["points"] else { return nil }
            var input = SVGNumberInput(points)
            guard let first = input.point() else { return nil }
            let path = CGMutablePath()
            path.move(to: first)
            while !input.atEnd {
                guard let next = input.point() else { return nil }
                path.addLine(to: next)
            }
            if tag == "polygon" { path.closeSubpath() }
            return path
        default:
            return nil
        }
    }
}

// SVG decimals can omit separators before signs and decimal points, and may
// carry an exponent. Arc flags are single digits and can touch each other
// and the next coordinate. Separators are SVG's: commas and the five ASCII
// spaces. Every read consumes input or fails, so a loop that stops on a
// failed read ends with its input.
struct SVGNumberInput {
    private let bytes: [UInt8]
    private var index = 0
    /// Read as a browser reads path data and points: at most one comma
    /// between arguments, after them only (comma-wsp), and none before a
    /// command's first argument or before the first token. Lucide's reader
    /// keeps the lenient default.
    private let strict: Bool

    init(_ source: String, strict: Bool = false) {
        bytes = Array(source.utf8)
        self.strict = strict
        if strict { skipWhitespace() }
    }

    private static func isSpace(_ byte: UInt8) -> Bool {
        byte == 0x20 || byte == 0x09 || byte == 0x0A || byte == 0x0C || byte == 0x0D
    }

    private static func isDigit(_ byte: UInt8) -> Bool { byte >= 0x30 && byte <= 0x39 }

    private var next: UInt8? { index < bytes.count ? bytes[index] : nil }

    /// Any run of commas and spaces.
    mutating func skipSeparators() {
        while let byte = next, byte == 0x2C || Self.isSpace(byte) { index += 1 }
    }

    mutating func skipWhitespace() {
        while let byte = next, Self.isSpace(byte) { index += 1 }
    }

    /// SVG's comma-wsp, which may also be empty: spaces, at most one comma,
    /// spaces. Says whether it read anything.
    @discardableResult
    mutating func skipCommaWhitespace() -> Bool {
        let start = index
        skipWhitespace()
        if next == 0x2C { index += 1 }
        skipWhitespace()
        return index > start
    }

    /// Only separators are left (in strict reading, only spaces: a
    /// trailing comma after an argument is already read).
    var atEnd: Bool { bytes[index...].allSatisfy { (!strict && $0 == 0x2C) || Self.isSpace($0) } }

    var atEndOfInput: Bool { index == bytes.count }

    mutating func command() -> Character? {
        if strict { skipWhitespace() } else { skipSeparators() }
        guard let byte = next, (0x41...0x5A).contains(byte) || (0x61...0x7A).contains(byte) else { return nil }
        index += 1
        if strict { skipWhitespace() }
        return Character(Unicode.Scalar(byte))
    }

    /// `[a-zA-Z]+`, as a transform function's name.
    mutating func name() -> String? {
        let start = index
        while let byte = next, (0x41...0x5A).contains(byte) || (0x61...0x7A).contains(byte) { index += 1 }
        return index > start ? String(decoding: bytes[start..<index], as: UTF8.self) : nil
    }

    /// `( number (comma-wsp number)* )` with optional spaces inside, or `()`.
    mutating func parenthesisedNumbers() -> [Double]? {
        guard next == 0x28 else { return nil }
        index += 1
        skipWhitespace()
        var numbers: [Double] = []
        var separated = true
        var comma = false
        // Each pass reads a number or returns.
        for _ in 0...bytes.count {
            skipWhitespace()
            // A comma needs a number after it.
            if next == 0x29 { if comma { return nil } else { break } }
            // Upstream splits the arguments on spaces and commas, so `10-5`
            // is one argument, and NaN.
            guard separated, let number = strictNumber() else { return nil }
            numbers.append(number)
            let start = index
            separated = skipCommaWhitespace()
            comma = bytes[start..<index].contains(0x2C)
        }
        guard next == 0x29 else { return nil }
        index += 1
        return numbers
    }

    /// A number after any separators, or in strict reading a number here
    /// and the comma-wsp after it.
    mutating func number() -> CGFloat? {
        guard strict else {
            skipSeparators()
            return strictNumber(svgGrammar: false)
        }
        guard let number = strictNumber() else { return nil }
        skipCommaWhitespace()
        return number
    }

    /// `[+-]? (digits ('.' digits)? | '.' digits) ([eE] [+-]? digits)?`,
    /// finite, right here, as Chrome and Safari read SVG numbers: a dot
    /// needs a digit after it, and an `e` that starts an exponent without
    /// digits fails the number. With `svgGrammar` false (Lucide's reader, and JavaScript's
    /// `Number` of a viewBox field) `5.` reads as 5 and the number ends
    /// before an `e` with no digits.
    mutating func strictNumber(svgGrammar: Bool = true) -> CGFloat? {
        let start = index
        if next == 0x2B || next == 0x2D { index += 1 }
        let integer = index
        while let byte = next, Self.isDigit(byte) { index += 1 }
        var digits = index - integer
        if next == 0x2E {
            index += 1
            let fraction = index
            while let byte = next, Self.isDigit(byte) { index += 1 }
            if svgGrammar, index == fraction { return nil }
            digits += index - fraction
        }
        guard digits > 0 else { return nil }
        // Blink and WebKit start an exponent only at an `e` with a byte after
        // it that is not `x` or `m` (`em`, `ex`); otherwise the number ends
        // before the `e`, which is then the next token.
        let startsExponent = index + 1 < bytes.count && bytes[index + 1] != 0x78 && bytes[index + 1] != 0x6D
        if next == 0x65 || next == 0x45, !svgGrammar || startsExponent {
            var exponent = index + 1
            if exponent < bytes.count, bytes[exponent] == 0x2B || bytes[exponent] == 0x2D { exponent += 1 }
            if exponent < bytes.count, Self.isDigit(bytes[exponent]) {
                index = exponent
                while let byte = next, Self.isDigit(byte) { index += 1 }
            } else if svgGrammar {
                return nil
            }
        }
        guard let value = Double(String(decoding: bytes[start..<index], as: UTF8.self)), value.isFinite else {
            return nil
        }
        return CGFloat(value)
    }

    mutating func point(from origin: CGPoint = .zero) -> CGPoint? {
        guard let x = number(), let y = number() else { return nil }
        return CGPoint(x: origin.x + x, y: origin.y + y)
    }

    mutating func flag() -> Bool? {
        if !strict { skipSeparators() }
        let flag: Bool
        switch next {
        case 0x30: flag = false
        case 0x31: flag = true
        default: return nil
        }
        index += 1
        if strict { skipCommaWhitespace() }
        return flag
    }
}

enum LucidePath {
    private enum Control {
        case cubic(CGPoint)
        case quadratic(CGPoint)
    }

    /// Path data as Lucide's artwork writes it: any error draws nothing.
    static func read(_ data: String) -> CGPath? { read(data, upToError: false) }

    /// Path data as a browser draws it: everything before the first error,
    /// and nothing unless it starts with a moveto.
    static func readUpToError(_ data: String) -> CGPath { read(data, upToError: true) ?? CGMutablePath() }

    private static func read(_ data: String, upToError: Bool) -> CGPath? {
        var input = SVGNumberInput(data, strict: upToError)
        let path = CGMutablePath()
        var command: Character?
        var current = CGPoint.zero
        var start = CGPoint.zero
        var control: Control?
        var moved = false
        // Each pass consumes input or ends the read.
        for _ in 0...data.utf8.count {
            if input.atEnd { break }
            if let next = input.command() { command = next }
            guard let op = command, moved || op == "M" || op == "m" else { return upToError ? path : nil }
            moved = true
            let origin = op.isLowercase ? current : .zero
            let previous = control
            control = nil

            switch op {
            case "M", "m":
                guard let end = input.point(from: origin) else { return upToError ? path : nil }
                path.move(to: end)
                current = end
                start = end
                command = op == "m" ? "l" : "L"
            case "L", "l":
                guard let end = input.point(from: origin) else { return upToError ? path : nil }
                path.addLine(to: end)
                current = end
            case "H", "h":
                guard let x = input.number() else { return upToError ? path : nil }
                current.x = origin.x + x
                path.addLine(to: current)
            case "V", "v":
                guard let y = input.number() else { return upToError ? path : nil }
                current.y = origin.y + y
                path.addLine(to: current)
            case "C", "c", "S", "s":
                let first: CGPoint
                if op == "C" || op == "c" {
                    guard let explicit = input.point(from: origin) else { return upToError ? path : nil }
                    first = explicit
                } else if case let .cubic(point)? = previous {
                    first = reflected(point, around: current)
                } else {
                    first = current
                }
                guard let second = input.point(from: origin), let end = input.point(from: origin) else { return upToError ? path : nil }
                path.addCurve(to: end, control1: first, control2: second)
                current = end
                control = .cubic(second)
            case "Q", "q", "T", "t":
                let first: CGPoint
                if op == "Q" || op == "q" {
                    guard let explicit = input.point(from: origin) else { return upToError ? path : nil }
                    first = explicit
                } else if case let .quadratic(point)? = previous {
                    first = reflected(point, around: current)
                } else {
                    first = current
                }
                guard let end = input.point(from: origin) else { return upToError ? path : nil }
                path.addQuadCurve(to: end, control: first)
                current = end
                control = .quadratic(first)
            case "A", "a":
                guard let rx = input.number(), let ry = input.number(), let rotation = input.number(),
                      let large = input.flag(), let sweep = input.flag(), let end = input.point(from: origin)
                else { return upToError ? path : nil }
                addArc(to: path, from: current, to: end, radii: CGSize(width: abs(rx), height: abs(ry)),
                       rotation: rotation, large: large, sweep: sweep)
                current = end
            case "Z", "z":
                path.closeSubpath()
                current = start
                command = nil
            default:
                return upToError ? path : nil
            }
        }
        return path
    }

    private static func reflected(_ point: CGPoint, around center: CGPoint) -> CGPoint {
        CGPoint(x: 2 * center.x - point.x, y: 2 * center.y - point.y)
    }

    // Convert SVG's endpoint form to a unit arc transformed onto its ellipse.
    // Enlarge impossible radii as SVG does before choosing the centre.
    private static func addArc(to path: CGMutablePath, from start: CGPoint, to end: CGPoint, radii: CGSize,
                               rotation: CGFloat, large: Bool, sweep: Bool) {
        guard start != end else { return }
        guard radii.width > 0, radii.height > 0 else {
            path.addLine(to: end)
            return
        }
        let phi = rotation * .pi / 180
        let c = cos(phi), s = sin(phi)
        let dx = (start.x - end.x) / 2, dy = (start.y - end.y) / 2
        let x = c * dx + s * dy, y = -s * dx + c * dy
        let scale = max(1, hypot(x / radii.width, y / radii.height))
        let rx = radii.width * scale, ry = radii.height * scale
        let u = x / rx, v = y / ry
        let distance = u * u + v * v
        let sign: CGFloat = large == sweep ? -1 : 1
        let factor = sign * sqrt(max(0, 1 / distance - 1))
        let centerX = factor * v, centerY = -factor * u

        let startAngle = atan2(v - centerY, u - centerX)
        let endAngle = atan2(-v - centerY, -u - centerX)
        var delta = endAngle - startAngle
        if sweep && delta < 0 { delta += 2 * .pi }
        if !sweep && delta > 0 { delta -= 2 * .pi }
        let transform = CGAffineTransform(
            a: rx * c, b: rx * s, c: -ry * s, d: ry * c,
            tx: (start.x + end.x) / 2 + rx * c * centerX - ry * s * centerY,
            ty: (start.y + end.y) / 2 + rx * s * centerX + ry * c * centerY)
        path.addRelativeArc(center: .zero, radius: 1, startAngle: startAngle, delta: delta, transform: transform)
    }
}

// Upstream's attribute checks for Svg and its shapes (lib/Svg/helpers.ts,
// Path.tsx, G.tsx and components/Svg/Svg.tsx), followed by what a browser
// then does with a value that passed them: a value it cannot parse is
// ignored, as an invalid presentation attribute is. Nothing else reaches the
// drawing; there is no pass-through.
//
// The runtime decodes each prop to its declared type first, so a value of
// another type (a string for a number) never reaches these checks.
import CoreGraphics

enum SvgAttributes {
    /// Upstream's cap on `d`, `points` and `viewBox`, in UTF-16 code units
    /// (`value.length < 20000`). It also bounds every loop over their
    /// commands, numbers and points.
    static let textLimit = 20_000
    /// Upstream's cap on a group's `transform`.
    static let transformLimit = 500

    // MARK: helpers.ts

    /// `n`: a finite number, else the attribute is omitted.
    static func number(_ value: Double?) -> Double? {
        guard let value, value.isFinite else { return nil }
        return value
    }

    /// `opacity`: a finite number clamped to 0...1, else omitted.
    static func opacity(_ value: Double?) -> Double? {
        number(value).map { min(1, max(0, $0)) }
    }

    /// `ok(value, POINTS)`: `/^[\d\s,.eE+-]*$/`, under the length cap.
    static func points(_ value: String?) -> String? {
        guard let text = shortText(value),
              text.unicodeScalars.allSatisfy({ ASCII.isDigit($0) || JSWhitespace.isWhitespace($0) || ",.eE+-".unicodeScalars.contains($0) })
        else { return nil }
        return text
    }

    private static func shortText(_ value: String?) -> String? {
        guard let value, value.utf16.count < textLimit else { return nil }
        return value
    }

    // MARK: Path.tsx

    private static let commands = Set("MmLlHhVvCcSsQqTtAaZz".unicodeScalars)

    /// The `d` upstream passes on: it matches
    /// `/^[MmLlHhVvCcSsQqTtAaZz\d\s,.eE+-]*$/`, is under the length cap, and
    /// its last command has whole sets of arguments (`complete`), so a
    /// command cut off mid-stream draws nothing.
    static func pathData(_ value: String?) -> String? {
        guard let d = shortText(value),
              d.unicodeScalars.allSatisfy({
                  commands.contains($0) || ASCII.isDigit($0) || JSWhitespace.isWhitespace($0)
                      || ",.eE+-".unicodeScalars.contains($0)
              }),
              complete(d) else { return nil }
        return d
    }

    private static func arity(_ command: Unicode.Scalar) -> Int {
        switch ASCII.lowercased(command) {
        case "m", "l", "t": 2
        case "h", "v": 1
        case "c": 6
        case "s", "q": 4
        case "a": 7
        default: 0
        }
    }

    /// Upstream's `complete`, step for step: the last command and its
    /// arguments, read as whole tokens, an arc's flags as single digits.
    private static func complete(_ d: String) -> Bool {
        let scalars = Array(d.unicodeScalars)
        guard let start = scalars.lastIndex(where: commands.contains) else {
            return JSWhitespace.trim(d).isEmpty
        }
        let arity = arity(scalars[start])
        var i = start + 1
        var count = 0
        // Each pass consumes at least one scalar or returns.
        for _ in 0...scalars.count {
            while i < scalars.count, scalars[i] == "," || JSWhitespace.isWhitespace(scalars[i]) { i += 1 }
            guard i < scalars.count else { break }
            let slot = count % 7
            let length = arity == 7 && (slot == 3 || slot == 4)
                ? (scalars[i] == "0" || scalars[i] == "1" ? 1 : 0)
                : numberToken(scalars, from: i)
            guard length > 0 else { return false }
            i += length
            count += 1
        }
        // A trailing "1." or "2e" still reads as a number, but more digits are on their way.
        if let last = scalars[start...].lastIndex(where: { !JSWhitespace.isWhitespace($0) }),
           ".eE+-".unicodeScalars.contains(scalars[last]) { return false }
        return arity == 0 ? count == 0 : count > 0 && count % arity == 0
    }

    /// The length of `/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i` at `start`, or 0.
    private static func numberToken(_ s: [Unicode.Scalar], from start: Int) -> Int {
        var i = start
        if i < s.count, s[i] == "+" || s[i] == "-" { i += 1 }
        let integer = i
        while i < s.count, ASCII.isDigit(s[i]) { i += 1 }
        if i > integer {
            if i < s.count, s[i] == "." {
                i += 1
                while i < s.count, ASCII.isDigit(s[i]) { i += 1 }
            }
        } else {
            guard i + 1 < s.count, s[i] == ".", ASCII.isDigit(s[i + 1]) else { return 0 }
            i += 1
            while i < s.count, ASCII.isDigit(s[i]) { i += 1 }
        }
        if i < s.count, s[i] == "e" || s[i] == "E" {
            var j = i + 1
            if j < s.count, s[j] == "+" || s[j] == "-" { j += 1 }
            let digits = j
            while j < s.count, ASCII.isDigit(s[j]) { j += 1 }
            if j > digits { i = j }
        }
        return i - start
    }

    // MARK: Polyline.tsx and Polygon.tsx

    /// A points list as a browser reads it: pairs up to the first error,
    /// without an odd last coordinate.
    static func pointList(_ text: String) -> [CGPoint] {
        var input = SVGNumberInput(text, strict: true)
        var numbers: [CGFloat] = []
        // Each pass reads a number or ends.
        for _ in 0...text.utf8.count {
            if input.atEnd { break }
            guard let number = input.number() else { break }
            numbers.append(number)
        }
        return stride(from: 0, to: numbers.count - 1, by: 2).map { CGPoint(x: numbers[$0], y: numbers[$0 + 1]) }
    }

    // MARK: G.tsx

    private static let transformArguments: [String: [Int]] = [
        "translate": [1, 2], "rotate": [1, 3], "scale": [1, 2], "skewX": [1], "skewY": [1], "matrix": [6],
    ]

    /// A group's transform, when upstream sends it and a browser can read it:
    /// each function is one upstream allows with an argument count it
    /// allows, every argument is a finite SVG number, and nothing else is in
    /// the value. Functions apply right to left, as SVG composes them.
    static func transform(_ value: String?) -> CGAffineTransform? {
        guard let value, value.utf16.count <= transformLimit else { return nil }
        // Upstream sends `value.trim()`, so JavaScript whitespace at the ends never reaches the browser.
        let text = JSWhitespace.trim(value)
        var input = SVGNumberInput(text)
        var combined = CGAffineTransform.identity
        var functions = 0
        // Each pass consumes at least one byte or returns.
        for _ in 0...text.utf8.count {
            input.skipWhitespace()
            if input.atEndOfInput { break }
            guard let name = input.name(), let arguments = transformArguments[name],
                  let values = input.parenthesisedNumbers(), arguments.contains(values.count) else { return nil }
            combined = function(name, values).concatenating(combined)
            functions += 1
        }
        let finite = [combined.a, combined.b, combined.c, combined.d, combined.tx, combined.ty].allSatisfy(\.isFinite)
        return functions > 0 && input.atEndOfInput && finite ? combined : nil
    }

    private static func function(_ name: String, _ v: [Double]) -> CGAffineTransform {
        func radians(_ degrees: Double) -> Double { degrees * .pi / 180 }
        switch (name, v.count) {
        case ("translate", _): return CGAffineTransform(translationX: v[0], y: v.count > 1 ? v[1] : 0)
        case ("scale", _): return CGAffineTransform(scaleX: v[0], y: v.count > 1 ? v[1] : v[0])
        case ("rotate", 3):
            return CGAffineTransform(translationX: -v[1], y: -v[2])
                .concatenating(CGAffineTransform(rotationAngle: radians(v[0])))
                .concatenating(CGAffineTransform(translationX: v[1], y: v[2]))
        case ("rotate", _): return CGAffineTransform(rotationAngle: radians(v[0]))
        case ("skewX", _): return CGAffineTransform(a: 1, b: 0, c: tan(radians(v[0])), d: 1, tx: 0, ty: 0)
        case ("skewY", _): return CGAffineTransform(a: 1, b: tan(radians(v[0])), c: 0, d: 1, tx: 0, ty: 0)
        default: return CGAffineTransform(a: v[0], b: v[1], c: v[2], d: v[3], tx: v[4], ty: v[5])
        }
    }

    // MARK: components/Svg/Svg.tsx

    /// What a drawing's `viewBox` gives it.
    struct ViewBox: Equatable {
        /// The box a browser reads from the value, or nil when it cannot
        /// read four numbers with a non-negative size, and so ignores it.
        let box: CGRect?
        /// `Number` of the third field, which sets the drawing's widest
        /// size when it has no width.
        let natural: Double?

        /// `0 0 100 100`: upstream's fallback, and a standalone shape's grid.
        static let hundred = ViewBox(box: CGRect(x: 0, y: 0, width: 100, height: 100), natural: 100)
    }

    /// Upstream sends `viewBox` when it matches
    /// `/^\s*[-\d.]+(\s*[\s,]\s*[-\d.]+){3}\s*$/` under the length cap, and
    /// `0 0 100 100` otherwise.
    static func viewBox(_ value: String?) -> ViewBox {
        guard let text = shortText(value), matchesViewBox(text) else { return .hundred }
        let fields = JSWhitespace.trim(text).unicodeScalars.split { $0 == "," || JSWhitespace.isWhitespace($0) }
        let natural = fields.count > 2 ? decimalNumber(String(String.UnicodeScalarView(fields[2]))) : nil
        var input = SVGNumberInput(text)
        var numbers: [Double] = []
        for index in 0..<4 {
            if index > 0 { input.skipCommaWhitespace() } else { input.skipWhitespace() }
            guard let number = input.strictNumber() else { return ViewBox(box: nil, natural: natural) }
            numbers.append(number)
        }
        input.skipWhitespace()
        guard input.atEndOfInput, numbers[2] >= 0, numbers[3] >= 0 else { return ViewBox(box: nil, natural: natural) }
        return ViewBox(box: CGRect(x: numbers[0], y: numbers[1], width: numbers[2], height: numbers[3]),
                       natural: natural)
    }

    private static func matchesViewBox(_ text: String) -> Bool {
        let scalars = Array(text.unicodeScalars)
        var i = 0
        func spaces() { while i < scalars.count, JSWhitespace.isWhitespace(scalars[i]) { i += 1 } }
        func field() -> Bool {
            let start = i
            while i < scalars.count, scalars[i] == "-" || scalars[i] == "." || ASCII.isDigit(scalars[i]) { i += 1 }
            return i > start
        }
        spaces()
        guard field() else { return false }
        for _ in 0..<3 {
            // `\s*[\s,]\s*`: at least one space or comma, with no second comma.
            let start = i
            spaces()
            if i < scalars.count, scalars[i] == "," { i += 1 }
            spaces()
            guard i > start, field() else { return false }
        }
        spaces()
        return i == scalars.count
    }

    /// JavaScript's `Number(text)` for a token of digits, dots and minus
    /// signs: finite decimal text gives its value, anything else NaN (nil).
    static func decimalNumber(_ text: String) -> Double? {
        var input = SVGNumberInput(text)
        guard let number = input.strictNumber(svgGrammar: false), input.atEndOfInput else { return nil }
        return number
    }
}

// Colors. Upstream's lib/functions/colors.ts.
//
// The hex parsing here is the function's own (`/^#?([\da-f]{3}|[\da-f]{6})$/i` on the trimmed
// text), not the components' color parsing (CSS colors and theme tokens).
import Foundation
import OpenUI

/// The hex color a fraction t of the way from one hex color to another, e.g. @MixColor("#ffffff", "#0285ff", 0.5) for a heatmap or a tint
@OpenUIName("MixColor")
@OpenUIFunction
struct OIUMixColor {
    var from: String
    var to: String
    var t: Double
    nonisolated func callAsFunction() throws -> String {
        try OIUFn.mixColor(from: from, to: to, t: t)
    }
}

extension OIUFn {
    /// Each channel `Math.round(v + (w - v) * k)` with t clamped to [0, 1], as two lowercase hex
    /// digits. The first color that is not hex throws, naming it as written.
    static func mixColor(from: String, to: String, t: Double) throws -> String {
        let a = try hexChannels(from)
        let b = try hexChannels(to)
        // Math.min(1, Math.max(0, t)), where NaN stays NaN: upstream then writes "#NaNNaNNaN".
        let k = jsMin(1, jsMax(0, t))
        var out = "#"
        for (v, w) in zip(a, b) {
            guard let channel = Int(exactly: jsRound(v + (w - v) * k)) else {
                out += "NaN"
                continue
            }
            out += channel < 16 ? "0" + String(channel, radix: 16) : String(channel, radix: 16)
        }
        return out
    }

    /// The three channels of a 3- or 6-digit hex color (a 3-digit color's digits doubled).
    private static func hexChannels(_ color: String) throws -> [Double] {
        var digits = Array(trim(Array(color.utf16)))
        if digits.first == 35 { digits.removeFirst() }
        let values = digits.compactMap { unit -> Int? in
            switch unit {
            case 0x30...0x39: return Int(unit - 0x30)
            case 0x41...0x46: return Int(unit - 0x41 + 10)
            case 0x61...0x66: return Int(unit - 0x61 + 10)
            default: return nil
            }
        }
        guard values.count == digits.count, values.count == 3 || values.count == 6 else {
            throw OIUFunctionError("not a hex color: \(color)")
        }
        var hex = (values.count == 3 ? values.flatMap { [$0, $0] } : values).makeIterator()
        var out: [Double] = []
        while let high = hex.next(), let low = hex.next() { out.append(Double(high * 16 + low)) }
        return out
    }
}

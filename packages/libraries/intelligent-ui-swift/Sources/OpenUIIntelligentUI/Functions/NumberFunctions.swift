// Numbers: maths, money and units. Upstream's lib/functions/numbers.ts, in its order.
import Foundation
import OpenUI

/// base raised to exponent
@OpenUIName("Pow")
@OpenUIFunction
struct OIUPow {
    var base: Double
    var exponent: Double
    nonisolated func callAsFunction() throws -> Double {
        try OIUFn.finite(OIUFn.power(base, exponent))
    }
}

/// Square root; null for a negative number
@OpenUIName("Sqrt")
@OpenUIFunction
struct OIUSqrt {
    var number: Double
    // A negative number is an expected input, not an error: null without a throw.
    nonisolated func callAsFunction() throws -> Double? {
        try number < 0 ? nil : OIUFn.finite(number.squareRoot())
    }
}

/// Random number from min to max (integer true: a whole number, max included); draws anew each time, so call it inside @Set
@OpenUIName("Random")
@OpenUIFunction
struct OIURandom {
    var min: Double
    var max: Double
    var integer: Bool?
    nonisolated func callAsFunction() throws -> Double {
        guard min.isFinite, max.isFinite else { throw OIUFunctionError("min and max must be numbers") }
        let lo = OIUFn.jsMin(min, max), hi = OIUFn.jsMax(min, max)
        guard integer == true else {
            let draw = try OIUFn.draw()
            return lo + draw * (hi - lo)
        }
        let first = lo.rounded(.up), last = hi.rounded(.down)
        guard first <= last else { throw OIUFunctionError("no whole number between min and max") }
        let draw = try OIUFn.draw()
        return first + (draw * (last - first + 1)).rounded(.down)
    }
}

/// number kept between min and max
@OpenUIName("Clamp")
@OpenUIFunction
struct OIUClamp {
    var number: Double
    var min: Double
    var max: Double
    nonisolated func callAsFunction() throws -> Double {
        try OIUFn.finite(OIUFn.jsMin(OIUFn.jsMax(number, OIUFn.jsMin(min, max)), OIUFn.jsMax(min, max)))
    }
}

/// part / total * 100, e.g. @Percent(3, 4) is 75; 0 when total is 0
@OpenUIName("Percent")
@OpenUIFunction
struct OIUPercent {
    var part: Double
    var total: Double
    nonisolated func callAsFunction() throws -> Double {
        try total == 0 ? 0 : OIUFn.finite((part / total) * 100)
    }
}

/// The value a fraction t of the way from a to b
@OpenUIName("Lerp")
@OpenUIFunction
struct OIULerp {
    var a: Double
    var b: Double
    var t: Double
    nonisolated func callAsFunction() throws -> Double {
        try OIUFn.finite(a + (b - a) * t)
    }
}

/// Splits total in proportion to weights, rounded to decimals (default 2), so the parts add up to exactly total, e.g. @Allocate(100, [1, 1, 1]) is [33.34, 33.33, 33.33]
@OpenUIName("Allocate")
@OpenUIFunction
struct OIUAllocate {
    var total: Double
    var weights: [Double]
    var decimals: Double?
    nonisolated func callAsFunction() throws -> [Double] {
        guard !weights.isEmpty, weights.allSatisfy({ $0.isFinite && $0 >= 0 }) else {
            throw OIUFunctionError("weights must be zero or more")
        }
        let sum = weights.reduce(0, +)
        // All-zero weights (a day with nothing to split across) give all zeros.
        guard sum != 0 else { return weights.map { _ in 0 } }
        // Whole units (cents for 2 decimals); the leftover units go to the largest remainders.
        let places = decimals ?? 2
        let scale = OIUFn.power(10, Swift.min(6, Swift.max(0, OIUFn.jsRound(places))))
        let units = OIUFn.jsRound(abs(total) * scale)
        let shares = weights.map { units * $0 / sum }
        var parts = shares.map { $0.rounded(.down) }
        let left = units - parts.reduce(0, +)
        // Upstream awards at most one unit per weight. If left is NaN its stopping condition
        // (left <= 0) never holds, and every part gains one.
        if left.isNaN || left >= Double(parts.count) {
            for index in parts.indices { parts[index] += 1 }
        } else if left > 0, let extra = Int(exactly: left) {
            let remainders = zip(shares, parts).map { $0 - $1 }
            OIUFn.awardAllocationBonuses(extra, remainders: remainders, parts: &parts)
        }
        return parts.map { (total < 0 ? -$0 : $0) / scale }
    }
}

/// Payment per period that repays principal over periods at rate percent per period, e.g. a 30-year loan at 6% a year: @Payment(300000, 6 / 12, 360)
@OpenUIName("Payment")
@OpenUIFunction
struct OIUPayment {
    var principal: Double
    var rate: Double
    var periods: Double
    nonisolated func callAsFunction() throws -> Double {
        guard periods > 0 else { throw OIUFunctionError("periods must be positive") }
        let r = rate / 100
        return try OIUFn.finite(r == 0 ? principal / periods : (principal * r) / (1 - OIUFn.power(1 + r, -periods)))
    }
}

/// value from one unit to another: mm cm m km in ft yd mi; mg g kg oz lb st; ml l tsp tbsp floz cup pt qt gal (US); m/s km/h mph kn; m2 km2 ft2 ha acre; c f k
@OpenUIName("Convert")
@OpenUIFunction
struct OIUConvert {
    var value: Double
    var from: String
    var to: String
    nonisolated func callAsFunction() throws -> Double {
        let a = OIUFn.string(OIUFn.trim(Array(from.utf16))).lowercased()
        let b = OIUFn.string(OIUFn.trim(Array(to.utf16))).lowercased()
        let temperatures = ["c", "f", "k"]
        if temperatures.contains(a), temperatures.contains(b) {
            let celsius = a == "f" ? (value - 32) * 5 / 9 : a == "k" ? value - 273.15 : value
            return try OIUFn.finite(b == "f" ? celsius * 9 / 5 + 32 : b == "k" ? celsius + 273.15 : celsius)
        }
        // These two keys resolve on Object.prototype; both have an undefined kind and factor,
        // so converting between them reaches finite(NaN).
        let inherited = ["constructor", "__proto__"]
        if inherited.contains(a), inherited.contains(b) { return try OIUFn.finite(.nan) }
        guard let source = OIUFn.unitFactors[a], let target = OIUFn.unitFactors[b], source.kind == target.kind else {
            throw OIUFunctionError("cannot convert \(from) to \(to)")
        }
        return try OIUFn.finite((value * source.factor) / target.factor)
    }
}

// MARK: Shared by the number functions

extension OIUFn {
    enum UnitKind { case length, mass, volume, speed, area }

    /// Units per kind, as the factor to the kind's base unit (m, kg, l, m/s, m2).
    static let unitFactors: [String: (kind: UnitKind, factor: Double)] = [
        "mm": (.length, 0.001), "cm": (.length, 0.01), "m": (.length, 1), "km": (.length, 1000),
        "in": (.length, 0.0254), "ft": (.length, 0.3048), "yd": (.length, 0.9144), "mi": (.length, 1609.344),
        "mg": (.mass, 1e-6), "g": (.mass, 0.001), "kg": (.mass, 1), "oz": (.mass, 0.028349523125),
        "lb": (.mass, 0.45359237), "st": (.mass, 6.35029318),
        "ml": (.volume, 0.001), "l": (.volume, 1), "tsp": (.volume, 0.00492892159375),
        "tbsp": (.volume, 0.0147867647812), "floz": (.volume, 0.0295735295625), "cup": (.volume, 0.2365882365),
        "pt": (.volume, 0.473176473), "qt": (.volume, 0.946352946), "gal": (.volume, 3.785411784),
        "m/s": (.speed, 1), "km/h": (.speed, 1 / 3.6), "mph": (.speed, 0.44704), "kn": (.speed, 0.514444),
        "m2": (.area, 1), "km2": (.area, 1e6), "ft2": (.area, 0.09290304),
        "ha": (.area, 10000), "acre": (.area, 4046.8564224),
    ]

    /// A draw from `IntelligentUI.environment.random`, checked to be in [0, 1).
    static func draw() throws -> Double {
        let value = IntelligentUI.environment.random()
        guard (0..<1).contains(value) else { throw OIUFunctionError("random draw must be in [0, 1)") }
        return value
    }

    /// Gives one unit to each of the largest remainders, ties in input order (upstream's sort by
    /// remainder, then index). Remainders are finite with a clear sign bit, so their bit patterns
    /// order as the values do; a byte-wise radix select finds the cutoff in linear time.
    static func awardAllocationBonuses(_ count: Int, remainders: [Double], parts: inout [Double]) {
        var prefix: UInt64 = 0
        var mask: UInt64 = 0
        var needed = count
        for shift in stride(from: 56, through: 0, by: -8) {
            var buckets = Array(repeating: 0, count: 256)
            for remainder in remainders {
                let bits = remainder.bitPattern
                if bits & mask == prefix { buckets[Int(UInt8(truncatingIfNeeded: bits >> shift))] += 1 }
            }
            for byte in buckets.indices.reversed() {
                if needed <= buckets[byte] {
                    prefix |= UInt64(byte) << shift
                    break
                }
                needed -= buckets[byte]
            }
            mask |= UInt64(0xff) << shift
        }
        let cutoff = Double(bitPattern: prefix)
        for (index, remainder) in zip(parts.indices, remainders) {
            if remainder > cutoff {
                parts[index] += 1
            } else if remainder == cutoff && needed > 0 {
                parts[index] += 1
                needed -= 1
            }
        }
    }
}

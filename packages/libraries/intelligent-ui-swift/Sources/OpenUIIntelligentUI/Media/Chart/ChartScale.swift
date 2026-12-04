// A numeric axis the way the web charts lay one out: the domain widened to round numbers, ticks
// a 1, 2 or 5 step apart, and the short number forms on the axis and in the tooltip.
import Foundation

enum ChartScale {
    /// The step between about `count` ticks over `low...high`: 1, 2 or 5 times a power of ten,
    /// as its exponent and factor so the ticks can be written without rounding error.
    private static func step(_ low: Double, _ high: Double, count: Int) -> (factor: Double, power: Int)? {
        let raw = (high - low) / Double(max(1, count))
        guard raw.isFinite, raw > 0 else { return nil }
        let power = Int(floor(log10(raw)))
        let error = raw / pow(10, Double(power))
        let factor: Double = error >= 50.0.squareRoot() ? 10 : error >= 10.0.squareRoot() ? 5 : error >= 2.0.squareRoot() ? 2 : 1
        return (factor, power)
    }

    /// `index` steps from zero. A step below one divides, so 0.1 steps give 0.3 and not 0.30000000000000004.
    private static func value(_ index: Double, _ step: (factor: Double, power: Int)) -> Double {
        step.power < 0 ? index / (pow(10, Double(-step.power)) / step.factor) : index * step.factor * pow(10, Double(step.power))
    }

    private static func index(_ value: Double, _ step: (factor: Double, power: Int)) -> Double {
        step.power < 0 ? value * (pow(10, Double(-step.power)) / step.factor) : value / (step.factor * pow(10, Double(step.power)))
    }

    /// `low...high` widened to whole steps of the size ten ticks would use.
    static func nice(_ low: Double, _ high: Double, count: Int = 10) -> (low: Double, high: Double) {
        var low = low, high = high
        var previous: (factor: Double, power: Int)?
        for _ in 0..<10 {
            guard let step = step(low, high, count: count) else { break }
            if let previous, previous == step { break }
            low = value(floor(index(low, step)), step)
            high = value(ceil(index(high, step)), step)
            previous = step
        }
        return (low, high)
    }

    /// The round values inside `low...high`, about `count` of them.
    static func ticks(_ low: Double, _ high: Double, count: Int) -> [Double] {
        guard low.isFinite, high.isFinite, low < high, let step = step(low, high, count: count) else {
            return low == high && low.isFinite ? [low] : []
        }
        let first = ceil(index(low, step)), last = floor(index(high, step))
        guard last >= first, last - first < 1000 else { return [] }
        return stride(from: first, through: last, by: 1).map { value($0, step) }
    }
}

enum ChartNumber {
    private static let fixed = Locale(identifier: "en_US_POSIX")

    /// A tick's label: 1.5K, 20M, 3B, 4T; a fraction to at most two places (0.5, 4.45); a whole
    /// number as it is.
    static func axis(_ value: Double) -> String {
        let size = abs(value)
        for (limit, unit) in [(1e12, "T"), (1e9, "B"), (1e6, "M"), (1e3, "K")] where size >= limit {
            let digits = size >= limit * 10 ? 0 : 1
            return (value / limit).formatted(.number.precision(.fractionLength(digits)).grouping(.never).locale(fixed)) + unit
        }
        if value.rounded() != value {
            return value.formatted(.number.precision(.fractionLength(0...2)).grouping(.never).locale(fixed))
        }
        return OIUFn.numberText(value)
    }

    /// A tooltip's value: grouped in the reader's locale below 100,000, then 123.4K, 1.2M and so on,
    /// cut (not rounded) to one decimal.
    static func tooltip(_ value: Double, locale: Locale) -> String {
        guard value.isFinite else { return OIUFn.numberText(value) }
        let size = abs(value), sign = value < 0 ? "-" : ""
        if size < 100_000 {
            return sign + size.formatted(.number.precision(.fractionLength(0...3)).locale(locale))
        }
        var scaled = size, unit = 0
        let units = ["", "K", "M", "B", "T"]
        while scaled >= 1000, unit < units.count - 1 {
            scaled /= 1000
            unit += 1
        }
        return sign + OIUFn.numberText(floor(scaled * 10) / 10) + units[unit]
    }
}

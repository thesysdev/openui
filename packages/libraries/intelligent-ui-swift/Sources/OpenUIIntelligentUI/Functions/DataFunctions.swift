// Data: shaping Query rows for tables and charts. Upstream's lib/functions/data.ts, in its order.
import Foundation
import OpenUI
import OpenUILang

enum OIUFnAgg: String, OpenUIChoice {
    case sum, avg, count, min, max
}

enum OIUFnDirection: String, OpenUIChoice {
    case desc, asc
}

enum OIUFnBucketUnit: String, OpenUIChoice {
    case day, week, month
}

// `{key: string | number, value: number}` (GroupBy and Bucket rows).
@OpenUIModel(.inline)
struct OIUFnKeyValue {
    var key: OIUFnTextOrNumber
    var value: Double
}

// `{key: string, value: number}` (Histogram bins).
@OpenUIModel(.inline)
struct OIUFnBin {
    var key: String
    var value: Double
}

// Stats' summary.
@OpenUIModel(.inline)
struct OIUFnSummary {
    var count: Double
    var min: Double
    var max: Double
    var mean: Double
    var median: Double
    var stdev: Double
}

/// One Pivot row, `Record<string, string | number>`, with its keys in JavaScript's order ("key",
/// then the columns). A Swift dictionary record would sort its keys, so the row keeps its pairs.
struct OIUFnPivotRow: OpenUIPropValue {
    let entries: [(key: String, value: OpenUIValue)]

    init(entries: [(key: String, value: OpenUIValue)]) { self.entries = entries }

    static var openUIPropType: OpenUIPropType { .record(.union([.string, .number])) }

    init?(openUIValue value: OpenUIValue) {
        guard case .object(let object) = value.kind else { return nil }
        entries = object.entries
    }

    var openUIValue: OpenUIValue { .record(entries.map { ($0.key, $0.value) }) }
}

/// One row per distinct key, in first-seen order; value is agg of field (default "sum"), or the row count without a field
@OpenUIName("GroupBy")
@OpenUIFunction
struct OIUGroupBy {
    var rows: [OpenUIValue]
    var key: String
    var field: String?
    var agg: OIUFnAgg?
    nonisolated func callAsFunction() throws -> [OIUFnKeyValue] {
        let aggregate = OIUFn.Aggregate(field: field, agg: agg)
        return try OIUFn.groups(rows, by: OIUFn.fieldReader(key, methods: true)).map { key, members in
            OIUFnKeyValue(key: key.value, value: aggregate(members))
        }
    }
}

/// One row per rowKey value, under key, with a column per colKey value holding agg of field, for stacked or grouped charts
@OpenUIName("Pivot")
@OpenUIFunction
struct OIUPivot {
    var rows: [OpenUIValue]
    var rowKey: String
    var colKey: String
    var field: String?
    var agg: OIUFnAgg?
    nonisolated func callAsFunction() throws -> [OIUFnPivotRow] {
        let column = OIUFn.fieldReader(colKey, methods: true)
        let aggregate = OIUFn.Aggregate(field: field, agg: agg)
        // Object assignment writes keys as text: a number and its text share a column, and
        // `__proto__` takes no own column.
        var names = ["key"]
        var seen: Set<String> = ["key"]
        var hasKeyColumn = false
        for (key, _) in try OIUFn.groups(rows, by: column) {
            let name = key.spelling
            if name == "key" { hasKeyColumn = true }
            if name != "__proto__", seen.insert(name).inserted { names.append(name) }
        }
        names = OIUFn.jsOrdered(names.map { (key: $0, value: ()) }).map(\.key)
        return try OIUFn.groups(rows, by: OIUFn.fieldReader(rowKey, methods: true)).map { key, members in
            var cells: [String: OpenUIValue] = [:]
            for (k, cell) in try OIUFn.groups(members, by: column) { cells[k.spelling] = .number(aggregate(cell)) }
            if !hasKeyColumn { cells["key"] = key.value.openUIValue }
            return OIUFnPivotRow(entries: names.map { ($0, cells[$0] ?? .number(0)) })
        }
    }
}

/// The n rows with the largest field ("asc": the smallest)
@OpenUIName("Top")
@OpenUIFunction
struct OIUTop {
    var rows: [OpenUIValue]
    var field: String
    var n: Double
    var direction: OIUFnDirection?
    nonisolated func callAsFunction() -> [OpenUIValue] {
        let read = OIUFn.fieldReader(field, methods: true)
        let count = Int(Swift.max(0, Swift.min(Double(rows.count), n.rounded(.towardZero))))
        guard count > 0 else { return [] }
        let sign: Double = direction == .asc ? 1 : -1
        // Rows without a number go last; ties keep the input order.
        let ranked = rows.enumerated().map { (row: $0.element, index: $0.offset, value: OIUFn.toNum(read($0.element))) }
            .sorted { a, b in
                switch (a.value, b.value) {
                case (nil, nil): return a.index < b.index
                case (nil, _): return false
                case (_, nil): return true
                case let (x?, y?):
                    let order = (x - y) * sign
                    return order != 0 ? order < 0 : a.index < b.index
                }
            }
        return ranked.prefix(count).map(\.row)
    }
}

/// Rows whose field is from min to max, both included; compares numbers, dates by day ("YYYY-MM-DD", ISO or a timestamp), or text. Leave min or max null for an open end
@OpenUIName("Between")
@OpenUIFunction
struct OIUBetween {
    var rows: [OpenUIValue]
    var field: String
    var min: OpenUIValue?
    var max: OpenUIValue?
    nonisolated func callAsFunction() throws -> [OpenUIValue] {
        let read = OIUFn.fieldReader(field, methods: true)
        let zone = IntelligentUI.environment.timeZone
        var low = min.map { OIUFn.CompareSide($0, zone: zone) }
        var high = max.map { OIUFn.CompareSide($0, zone: zone) }
        return try rows.filter { row in
            guard let value = read(row), !value.isNull else { return false }
            var item = OIUFn.CompareSide(value, zone: zone)
            if low != nil, try !(item.compare(to: &low!) >= 0) { return false }
            if high != nil, try !(item.compare(to: &high!) <= 0) { return false }
            return true
        }
    }
}

/// Rows per day, week (from Monday) or month of dateField, in date order, empty periods 0 for sum and count; key is "YYYY-MM-DD", or "YYYY-MM" for months
@OpenUIName("Bucket")
@OpenUIFunction
struct OIUBucket {
    var rows: [OpenUIValue]
    var dateField: String
    var unit: OIUFnBucketUnit
    var field: String?
    var agg: OIUFnAgg?
    nonisolated func callAsFunction() throws -> [OIUFnKeyValue] {
        let read = OIUFn.fieldReader(dateField, methods: true)
        let aggregate = OIUFn.Aggregate(field: field, agg: agg)
        let zone = IntelligentUI.environment.timeZone
        // A valid instant can have a local midnight outside Date.UTC's range: its period is NaN
        // (nil here), kept apart from a date that failed to parse (skipped).
        var buckets: [Int?: [OpenUIValue]] = [:]
        var starts: [Int?] = []
        for row in rows {
            guard let raw = read(row), let day = OIUFn.dataDay(raw, zone: zone) else { continue }
            let start = Int(exactly: day).flatMap { day -> Int? in
                let period = OIUFn.periodStart(day, unit: unit)
                return unit == .month && !OIUFn.CivilDate.inRange(period) ? nil : period
            }
            if buckets[start] == nil { starts.append(start) }
            buckets[start, default: []].append(row)
        }
        var out: [OIUFnKeyValue] = []
        func append(_ day: Int) throws {
            guard out.count < OIUFn.maxItems else { throw OIUFunctionError("more than \(OIUFn.maxItems) periods") }
            let value = buckets[day].map { aggregate($0) } ?? 0
            let label = try OIUFn.CivilDate.isoDay(Double(day))
            out.append(OIUFnKeyValue(key: .text(unit == .month ? String(label.prefix(7)) : label), value: value))
        }
        guard let (first, last) = OIUFn.periodBounds(starts), first <= last else { return [] }
        guard OIUFn.CivilDate.inRange(first) else { throw OIUFunctionError("Invalid Date") }
        if aggregate.mode == .count || aggregate.mode == .sum {
            var day = first
            while day <= last {
                try append(day)
                day = OIUFn.nextPeriod(day, unit: unit)
            }
        } else {
            let januaryZero = OIUFn.CivilDate.days(year: 0, month: 1, date: 1)
            let february1900 = OIUFn.CivilDate.days(year: 1900, month: 2, date: 1)
            var occupied: [Int] = []
            for case let day? in starts where day >= first && day <= last {
                // Date.UTC maps year zero to 1900 when stepping from January to February, so
                // upstream's walk skips that span.
                if unit == .month, first < januaryZero, day > januaryZero, day < february1900 { continue }
                guard occupied.count < OIUFn.maxItems else { throw OIUFunctionError("more than \(OIUFn.maxItems) periods") }
                occupied.append(day)
            }
            for day in occupied.sorted() { try append(day) }
        }
        return out
    }
}

/// Copy of the rows with field replaced by its running total (field "" for a list of numbers)
@OpenUIName("Cumulative")
@OpenUIFunction
struct OIUCumulative {
    var rows: [OpenUIValue]
    var field: String
    nonisolated func callAsFunction() -> [OpenUIValue] {
        let read = OIUFn.fieldReader(field, methods: true)
        var total = 0.0
        let totals = rows.map { row in
            total += OIUFn.toNum(read(row)) ?? 0
            return total
        }
        return OIUFn.mapField(rows, field, totals)
    }
}

/// Copy of the rows with field replaced by the average of its last window values (field "" for a list of numbers)
@OpenUIName("MovingAvg")
@OpenUIFunction
struct OIUMovingAvg {
    var rows: [OpenUIValue]
    var field: String
    var window: Double
    nonisolated func callAsFunction() throws -> [OpenUIValue] {
        let w = window.rounded(.towardZero)
        guard w >= 1 else { throw OIUFunctionError("window must be at least 1") }
        let read = OIUFn.fieldReader(field, methods: true)
        let values = rows.map { OIUFn.toNum(read($0)) ?? 0 }
        let averages = OIUFn.movingAverages(values, window: Int(Swift.min(Double(values.count), w)))
        return OIUFn.mapField(rows, field, averages)
    }
}

/// Percent change from previous to current, e.g. @Change(120, 100) is 20; null when previous is 0
@OpenUIName("Change")
@OpenUIFunction
struct OIUChange {
    var current: Double
    var previous: Double
    // No previous value is normal while data loads, so it is null without an error.
    nonisolated func callAsFunction() throws -> Double? {
        try previous == 0 ? nil : OIUFn.finite((current - previous) / abs(previous) * 100)
    }
}

/// Counts numbers into equal-width bins as {key, value} rows: key is the bin's start, value the count; min and max fix the range, default the data's
@OpenUIName("Histogram")
@OpenUIFunction
struct OIUHistogram {
    var values: [Double]
    var bins: Double
    var min: Double?
    var max: Double?
    nonisolated func callAsFunction() throws -> [OIUFnBin] {
        let n = bins.rounded(.towardZero)
        guard (1...500).contains(n) else { throw OIUFunctionError("bins must be from 1 to 500") }
        let finite = values.filter(\.isFinite)
        let lo = min ?? (finite.isEmpty ? 0 : finite.dropFirst().reduce(finite[0], OIUFn.jsMin))
        let top = max ?? (finite.isEmpty ? 1 : finite.dropFirst().reduce(finite[0], OIUFn.jsMax))
        let hi = top <= lo ? lo + 1 : top
        let width = (hi - lo) / n
        let decimals = Swift.max(0, 1 - floor(log10(width)))
        guard decimals <= 100 else { throw OIUFunctionError("toFixed() argument must be between 0 and 100") }
        var counts = Array(repeating: 0, count: Int(n))
        for value in finite where value >= lo && value <= hi {
            let index = floor((value - lo) / width)
            if !index.isNaN { counts[Int(Swift.min(n - 1, index))] += 1 }
        }
        return counts.enumerated().map { i, count in
            let key = OIUFn.fixed(lo + Double(i) * width, places: Int(decimals))
            return OIUFnBin(key: OIUFn.numberText(key), value: Double(count))
        }
    }
}

/// Summary of numbers, all zeros for an empty list
@OpenUIName("Stats")
@OpenUIFunction
struct OIUStats {
    var values: [Double]
    nonisolated func callAsFunction() -> OIUFnSummary {
        let values = self.values.filter(\.isFinite)
        guard !values.isEmpty else { return OIUFnSummary(count: 0, min: 0, max: 0, mean: 0, median: 0, stdev: 0) }
        let count = Double(values.count)
        let sorted = values.sorted()
        let mean = values.reduce(0, +) / count
        let middle = sorted.count / 2
        let median = sorted.count.isMultiple(of: 2) ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
        let variance = values.reduce(0.0) { sum, value in
            let delta = value - mean
            return sum + delta * delta
        }
        return OIUFnSummary(count: count, min: sorted[0], max: sorted[sorted.count - 1], mean: mean, median: median,
                            stdev: (variance / count).squareRoot())
    }
}

// MARK: Shared by the data functions

extension OIUFn {
    /// A `Map` key of helpers.ts `groups`: a number (SameValueZero: -0 is 0, NaN is NaN), or the
    /// text of anything else ("Unknown" for null, undefined and "").
    enum GroupKey: Hashable {
        case number(Double), nan, text([UInt16])

        init(_ raw: OpenUIValue?) throws {
            if let raw, case .number(let n) = raw.kind {
                self = n.isNaN ? .nan : .number(n == 0 ? 0 : n)
                return
            }
            guard let raw, !raw.isNull, units(raw)?.isEmpty != true else {
                self = .text(Array("Unknown".utf16))
                return
            }
            self = .text(try OIUFn.text(raw))
        }

        var value: OIUFnTextOrNumber {
            switch self {
            case .number(let n): return .number(n)
            case .nan: return .number(.nan)
            case .text(let units): return .text(string(units))
            }
        }

        /// `String(key)`, the column name a key writes.
        var spelling: String {
            switch self {
            case .number(let n): return numberText(n)
            case .nan: return "NaN"
            case .text(let units): return string(units)
            }
        }
    }

    /// helpers.ts `groups`: the rows by key, keys in first-seen order.
    static func groups(_ rows: [OpenUIValue], by read: (OpenUIValue) -> OpenUIValue?) throws -> [(GroupKey, [OpenUIValue])] {
        var order: [GroupKey] = []
        var members: [GroupKey: [OpenUIValue]] = [:]
        for row in rows {
            let key = try GroupKey(read(row))
            if members[key] == nil { order.append(key) }
            members[key, default: []].append(row)
        }
        return order.map { ($0, members[$0] ?? []) }
    }

    /// helpers.ts `aggregate` with data.ts `defaultAgg`: sum of field by default, the row count
    /// without a field.
    struct Aggregate {
        let mode: OIUFnAgg
        let read: (OpenUIValue) -> OpenUIValue?

        init(field: String?, agg: OIUFnAgg?) {
            let field = field ?? ""
            mode = agg ?? (field.isEmpty ? .count : .sum)
            read = fieldReader(field)
        }

        func callAsFunction(_ rows: [OpenUIValue]) -> Double {
            if mode == .count { return Double(rows.count) }
            let values = rows.compactMap { toNum(read($0)) }
            guard let first = values.first else { return 0 }
            switch mode {
            case .min: return values.dropFirst().reduce(first, jsMin)
            case .max: return values.dropFirst().reduce(first, jsMax)
            case .avg: return values.reduce(0, +) / Double(values.count)
            default: return values.reduce(0, +)
            }
        }
    }

    /// A copy of each row with `field` set to its number ({...row, [field]: n}: an array or a
    /// string spreads its indexes, other scalars nothing); field "" gives the numbers.
    static func mapField(_ rows: [OpenUIValue], _ field: String, _ values: [Double]) -> [OpenUIValue] {
        if field.isEmpty { return values.map { .number($0) } }
        return zip(rows, values).map { row, n in
            var entries: [(key: String, value: OpenUIValue)]
            switch row.kind {
            case .object(let object): entries = object.entries
            case .array(let array): entries = array.items.enumerated().map { (String($0.offset), $0.element) }
            case .string(let text): entries = text.utf16.enumerated().map { (String($0.offset), value([$0.element])) }
            default: entries = []
            }
            if let i = entries.firstIndex(where: { $0.key == field }) {
                entries[i] = (field, .number(n))
            } else {
                entries.append((field, .number(n)))
            }
            return .record(jsOrdered(entries).map { ($0.key, $0.value) })
        }
    }

    /// The average of each value's last `window` values, each sum added left to right as
    /// upstream's `reduce`. When no partial sum can lose a bit, sliding the window is exact and
    /// gives the same numbers in linear time.
    static func movingAverages(_ values: [Double], window: Int) -> [Double] {
        guard !values.isEmpty, (1...values.count).contains(window) else { return [] }
        let slideExactly = window == 1 || sumsAreExact(values, window: window)
        var sum = 0.0
        var averages: [Double] = []
        averages.reserveCapacity(values.count)
        for (index, value) in values.prefix(window).enumerated() {
            sum += value
            averages.append(sum / Double(index + 1))
        }
        for (start, pair) in zip(values, values.dropFirst(window)).enumerated() {
            if slideExactly {
                sum = sum + -pair.0 + pair.1
            } else {
                sum = values.dropFirst(start + 1).prefix(window).reduce(0, +)
            }
            averages.append(sum / Double(window))
        }
        return averages
    }

    // Every partial sum is bounded by window * the largest magnitude, in units of the smallest
    // set bit of the input; if that fits in 53 bits, every sum is exact.
    private static func sumsAreExact(_ values: [Double], window: Int) -> Bool {
        var highest = Int.min, lowest = Int.max
        for value in values where value != 0 {
            highest = Swift.max(highest, Int(value.exponent))
            lowest = Swift.min(lowest, Int(value.exponent) - value.significandWidth)
        }
        guard highest != .min else { return true }
        let growth = Int.bitWidth - (window - 1).leadingZeroBitCount
        let sumExponent = highest + growth
        return sumExponent <= Int(Double.greatestFiniteMagnitude.exponent) && sumExponent - lowest <= Double.significandBitCount
    }

    /// data.ts's day of a row's date: nil when it is not a string or a number or does not parse;
    /// NaN when the instant is valid but its local midnight is outside Date.UTC's range.
    static func dataDay(_ value: OpenUIValue, zone: TimeZone) -> Double? {
        let input: OIUFnTextOrNumber
        switch value.kind {
        case .string(let text): input = .text(text.string)
        case .number(let n): input = .number(n)
        default: return nil
        }
        guard let parsed = try? parseDate(input, zone: zone) else { return nil }
        return parsed.day.map(Double.init) ?? .nan
    }

    /// data.ts `periodStart`: Monday of a week, the first of a month.
    static func periodStart(_ day: Int, unit: OIUFnBucketUnit) -> Int {
        switch unit {
        case .week: return day - floorMod(day + 3, 7)
        case .month:
            let date = CivilDate(day: day)
            return CivilDate.days(year: date.utcYear, month: date.month, date: 1)
        case .day: return day
        }
    }

    /// data.ts `nextPeriod`.
    static func nextPeriod(_ day: Int, unit: OIUFnBucketUnit) -> Int {
        guard unit == .month else { return day + (unit == .week ? 7 : 1) }
        let date = CivilDate(day: day)
        return CivilDate.days(year: date.utcYear + (date.month == 12 ? 1 : 0), month: date.month % 12 + 1, date: 1)
    }

    /// The first and last of data.ts's `starts.sort((a, b) => a - b)`, nil when either is NaN.
    static func periodBounds(_ starts: [Int?]) -> (Int, Int)? {
        let sorted = jsSort(starts.map { $0.map(Double.init) ?? .nan }) { $0 - $1 }
        guard let first = sorted.first.flatMap({ Int(exactly: $0) }), let last = sorted.last.flatMap({ Int(exactly: $0) })
        else { return nil }
        return (first, last)
    }

    /// `Array.prototype.sort(comparator)` as JavaScriptCore runs it: a bottom-up merge sort that
    /// takes the right item only when `comparator(right, left) < 0`. With NaN in the values the
    /// comparator is inconsistent (every comparison with NaN keeps the left item), and this order
    /// is what Bun gives; Swift's sort requires a strict weak ordering.
    static func jsSort(_ values: [Double], by comparator: (Double, Double) -> Double) -> [Double] {
        guard values.count > 1 else { return values }
        var source = values
        var target = values
        var width = 1
        while width < values.count {
            var start = 0
            while start < values.count {
                var left = start
                let leftEnd = Swift.min(left + width, values.count)
                var right = leftEnd
                let rightEnd = Swift.min(right + width, values.count)
                for index in start..<rightEnd {
                    if right < rightEnd && (left >= leftEnd || comparator(source[right], source[left]) < 0) {
                        target[index] = source[right]
                        right += 1
                    } else {
                        target[index] = source[left]
                        left += 1
                    }
                }
                start += 2 * width
            }
            swap(&source, &target)
            width *= 2
        }
        return source
    }

    /// data.ts `compare` for one side, with each conversion done once.
    struct CompareSide {
        let value: OpenUIValue
        let zone: TimeZone
        private var cachedNumber: Double??
        private var cachedIsoPrefix: Bool?
        private var cachedDay: Double??
        private var cachedText: [UInt16]?

        init(_ value: OpenUIValue, zone: TimeZone) {
            self.value = value
            self.zone = zone
        }

        mutating func number() -> Double? {
            if let cachedNumber { return cachedNumber }
            let n = toNum(value)
            cachedNumber = .some(n)
            return n
        }

        /// `/^\d{4}-\d{2}-\d{2}/` on the trimmed text.
        mutating func isoPrefix() -> Bool {
            if let cachedIsoPrefix { return cachedIsoPrefix }
            var result = false
            if let text = units(value) {
                let prefix = Array(trim(text).prefix(10))
                result = prefix.count == 10 && prefix.enumerated().allSatisfy { i, unit in
                    (i == 4 || i == 7) ? unit == 45 : (48...57).contains(unit)
                }
            }
            cachedIsoPrefix = result
            return result
        }

        mutating func day() -> Double? {
            if let cachedDay { return cachedDay }
            let day = dataDay(value, zone: zone)
            cachedDay = .some(day)
            return day
        }

        mutating func text() throws -> [UInt16] {
            if let cachedText { return cachedText }
            let text = try OIUFn.text(value)
            cachedText = text
            return text
        }

        mutating func compare(to bound: inout CompareSide) throws -> Double {
            let x = number(), y = bound.number()
            if let x, let y { return x - y }
            let leftIso = isoPrefix(), rightIso = bound.isoPrefix()
            if leftIso || rightIso, leftIso || x != nil, rightIso || y != nil, let left = day(), let right = bound.day() {
                return left - right
            }
            let left = try text(), right = try bound.text()
            for (a, b) in zip(left, right) where a != b { return a < b ? -1 : 1 }
            return Double(left.count - right.count)
        }
    }
}

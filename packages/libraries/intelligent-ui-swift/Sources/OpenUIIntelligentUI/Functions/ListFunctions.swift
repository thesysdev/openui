// Lists: copy, search and reshape the lists held in $variables. Upstream's lib/functions/lists.ts,
// in its order.
import Foundation
import OpenUI
import OpenUILang

// `any[] | string` (Includes and Slice). Plain comments: a doc comment would become a description.
@OpenUIModel
enum OIUFnListOrText {
    case list([OpenUIValue])
    case text(String)
}

/// Copy of the list with item added at the end
@OpenUIName("Append")
@OpenUIFunction
struct OIUAppend {
    var list: [OpenUIValue]
    var item: OpenUIValue
    nonisolated func callAsFunction() throws -> [OpenUIValue] {
        try OIUFn.checkLength(list.count, adding: 1)
        return list + [item]
    }
}

/// Copy of the list with item added at the start
@OpenUIName("Prepend")
@OpenUIFunction
struct OIUPrepend {
    var list: [OpenUIValue]
    var item: OpenUIValue
    nonisolated func callAsFunction() throws -> [OpenUIValue] {
        try OIUFn.checkLength(list.count, adding: 1)
        return [item] + list
    }
}

/// Joins two lists
@OpenUIName("Concat")
@OpenUIFunction
struct OIUConcat {
    var list: [OpenUIValue]
    var more: [OpenUIValue]
    nonisolated func callAsFunction() throws -> [OpenUIValue] {
        try OIUFn.checkLength(list.count, adding: more.count)
        return list + more
    }
}

/// Copy without the items whose field equals value; field "" compares the items themselves
@OpenUIName("Remove")
@OpenUIFunction
struct OIURemove {
    var list: [OpenUIValue]
    var field: String
    var value: OpenUIValue
    nonisolated func callAsFunction() -> [OpenUIValue] {
        let matches = OIUFn.matchField(field, value)
        return list.filter { !matches($0) }
    }
}

/// Copy without the item at index (0-based; negative counts from the end)
@OpenUIName("RemoveAt")
@OpenUIFunction
struct OIURemoveAt {
    var list: [OpenUIValue]
    var index: Double
    nonisolated func callAsFunction() -> [OpenUIValue] {
        let at = OIUFn.jsTrunc(index)
        let i = at < 0 ? Double(list.count) + at : at
        return list.enumerated().compactMap { Double($0.offset) == i ? nil : $0.element }
    }
}

/// Copy where items whose field equals value get setField set to setValue
@OpenUIName("Update")
@OpenUIFunction
struct OIUUpdate {
    var list: [OpenUIValue]
    var field: String
    var value: OpenUIValue
    var setField: String
    var setValue: OpenUIValue
    nonisolated func callAsFunction() -> [OpenUIValue] {
        let matches = OIUFn.matchField(field, value)
        return list.map { item in
            guard case .object(let object) = item.kind, matches(item) else { return item }
            var entries = object.entries.map { ($0.key, $0.value) }
            if let i = entries.firstIndex(where: { $0.0 == setField }) {
                entries[i] = (setField, setValue)
            } else {
                entries.append((setField, setValue))
            }
            return .record(entries)
        }
    }
}

/// Adds item if missing, removes it if present (a set of strings or numbers)
@OpenUIName("Toggle")
@OpenUIFunction
struct OIUToggle {
    var list: [OpenUIValue]
    var item: OpenUIValue
    nonisolated func callAsFunction() -> [OpenUIValue] {
        let key = OIUFn.key(item)
        let kept = list.filter { OIUFn.key($0) != key }
        return kept.count == list.count ? list + [item] : kept
    }
}

/// True if the list has item, or the text contains it
@OpenUIName("Includes")
@OpenUIFunction
struct OIUIncludes {
    var list: OIUFnListOrText
    var item: OpenUIValue
    nonisolated func callAsFunction() throws -> Bool {
        switch list {
        case .text(let text):
            let needle = try OIUFn.text(item)
            return needle.isEmpty || Array(text.utf16).firstRange(of: needle) != nil
        case .list(let items):
            let key = OIUFn.key(item)
            return items.contains { OIUFn.key($0) == key }
        }
    }
}

/// First item whose field equals value, or null
@OpenUIName("Find")
@OpenUIFunction
struct OIUFind {
    var list: [OpenUIValue]
    var field: String
    var value: OpenUIValue
    nonisolated func callAsFunction() -> OpenUIValue {
        let matches = OIUFn.matchField(field, value)
        return list.first(where: matches) ?? .null
    }
}

/// Index of item in the list, or -1
@OpenUIName("IndexOf")
@OpenUIFunction
struct OIUIndexOf {
    var list: [OpenUIValue]
    var item: OpenUIValue
    nonisolated func callAsFunction() -> Double {
        let key = OIUFn.key(item)
        return Double(list.firstIndex { OIUFn.key($0) == key } ?? -1)
    }
}

/// The first n items; a negative n takes the last n
@OpenUIName("Take")
@OpenUIFunction
struct OIUTake {
    var list: [OpenUIValue]
    var n: Double
    nonisolated func callAsFunction() -> [OpenUIValue] {
        // JavaScript keeps -0 a non-negative count: Math.trunc(-0.5) takes nothing.
        let k = OIUFn.jsTrunc(n)
        let count = OIUFn.count(k, length: list.count)
        return k >= 0 ? Array(list.prefix(count)) : Array(list.suffix(-count))
    }
}

/// Items, or characters of text, from start up to end (not included); negative counts from the end
@OpenUIName("Slice")
@OpenUIFunction
struct OIUSlice {
    var list: OIUFnListOrText
    var start: Double
    var end: Double?
    nonisolated func callAsFunction() -> OIUFnListOrText {
        func bounds(_ length: Int) -> Range<Int> {
            func index(_ n: Double) -> Int {
                let offset = OIUFn.count(n, length: length)
                return offset < 0 ? length + offset : offset
            }
            let lower = index(start)
            return lower..<Swift.max(lower, end.map(index) ?? length)
        }
        switch list {
        case .list(let items):
            return .list(Array(items[bounds(items.count)]))
        case .text(let text):
            // JavaScript slices code units.
            let units = Array(text.utf16)
            return .text(OIUFn.string(units[bounds(units.count)]))
        }
    }
}

/// Distinct items in first-seen order
@OpenUIName("Unique")
@OpenUIFunction
struct OIUUnique {
    var list: [OpenUIValue]
    nonisolated func callAsFunction() -> [OpenUIValue] {
        // Primitives are equal when String(item) is (1 and "1", null and "null"); containers as `same`.
        var primitives = Set<[UInt16]>()
        var containers = Set<[UInt16]>()
        return list.filter { item in
            if let text = OIUFn.primitiveText(item) { return primitives.insert(text).inserted }
            return containers.insert(OIUFn.key(item)).inserted
        }
    }
}

/// Copy in reverse order
@OpenUIName("Reverse")
@OpenUIFunction
struct OIUReverse {
    var list: [OpenUIValue]
    nonisolated func callAsFunction() -> [OpenUIValue] { list.reversed() }
}

/// Numbers from start up to end (not included) by step (default 1), e.g. @Range(0, 3) is [0, 1, 2]
@OpenUIName("Range")
@OpenUIFunction
struct OIURange {
    var start: Double
    var end: Double
    var step: Double?
    nonisolated func callAsFunction() throws -> [Double] {
        let step = self.step ?? 1
        guard step.isFinite, step != 0 else { throw OIUFunctionError("step must be a non-zero number") }
        let count = OIUFn.jsMax(0, ((end - start) / step).rounded(.up))
        guard count <= Double(OIUFn.maxItems) else { throw OIUFunctionError("more than \(OIUFn.maxItems) items") }
        let whole = start.rounded() == start && step.rounded() == step
        // Rounding keeps fractional steps clean: 0.1 * 3 is 0.30000000000000004.
        return (0..<Int(count)).map { i in
            let value = start + Double(i) * step
            return whole ? value : OIUFn.precision12(value)
        }
    }
}

/// A random item, or null for an empty list; draws anew each time, so call it inside @Set
@OpenUIName("Pick")
@OpenUIFunction
struct OIUPick {
    var list: [OpenUIValue]
    nonisolated func callAsFunction() throws -> OpenUIValue {
        guard !list.isEmpty else { return .null }
        return list[try OIUFn.drawIndex(count: list.count)]
    }
}

/// Copy in random order; call it inside @Set
@OpenUIName("Shuffle")
@OpenUIFunction
struct OIUShuffle {
    var list: [OpenUIValue]
    nonisolated func callAsFunction() throws -> [OpenUIValue] {
        var out = list
        for size in stride(from: out.count, to: 1, by: -1) {
            out.swapAt(size - 1, try OIUFn.drawIndex(count: size))
        }
        return out
    }
}

/// One list from a list of lists, e.g. [[1, 2], [3]] is [1, 2, 3]
@OpenUIName("Flatten")
@OpenUIFunction
struct OIUFlatten {
    var list: [OpenUIValue]
    nonisolated func callAsFunction() throws -> [OpenUIValue] {
        var out: [OpenUIValue] = []
        for item in list {
            let items = OIUFn.items(item) ?? [item]
            try OIUFn.checkLength(out.count, adding: items.count)
            out.append(contentsOf: items)
        }
        return out
    }
}

/// The list cut into lists of size items, e.g. for weeks of 7 days or pages
@OpenUIName("Chunk")
@OpenUIFunction
struct OIUChunk {
    var list: [OpenUIValue]
    var size: Double
    nonisolated func callAsFunction() throws -> [[OpenUIValue]] {
        let n = OIUFn.jsTrunc(size)
        guard n >= 1 else { throw OIUFunctionError("size must be 1 or more") }
        let width = OIUFn.count(n, length: list.count)
        var chunks: [[OpenUIValue]] = []
        var tail = list[...]
        while !tail.isEmpty {
            chunks.append(Array(tail.prefix(width)))
            tail = tail.dropFirst(width)
        }
        return chunks
    }
}

// MARK: Shared by the list functions

extension OIUFn {
    static func checkLength(_ count: Int, adding: Int) throws {
        guard count <= maxItems - adding else { throw OIUFunctionError("more than \(maxItems) items") }
    }

    /// A truncated JavaScript count clamped to ±length, so it converts to Int safely.
    static func count(_ number: Double, length: Int) -> Int {
        Int(Swift.max(-Double(length), Swift.min(number.rounded(.towardZero), Double(length))))
    }

    /// `Math.floor(Math.random() * count)`, from `IntelligentUI.environment.random`.
    static func drawIndex(count: Int) throws -> Int {
        let draw = IntelligentUI.environment.random()
        guard (0..<1).contains(draw), let index = Int(exactly: (draw * Double(count)).rounded(.down)), index < count
        else { throw OIUFunctionError("random draw must be in [0, 1)") }
        return index
    }

    /// `same(read(item, field), value)`, with the path and the value's key built once.
    static func matchField(_ field: String, _ value: OpenUIValue) -> (OpenUIValue) -> Bool {
        let target = key(value)
        let read = fieldReader(field)
        return { item in read(item).map { key($0) == target } ?? false }
    }
}

// Native only: JavaScript `new RegExp(pattern).test(value)` without flags (Annex B syntax), over
// UTF-16 code units, with a bounded matcher for model-supplied `pattern` rules (brief "Safety
// design" 5). No NSRegularExpression and no recursion over the input:
// - the parser is iterative and rejects what V8 rejects (the rule then passes, as lang-core's catch);
//   it accepts what current V8 accepts: pattern modifiers `(?ims-ims:…)` (non-Unicode Canonicalize
//   for `i`), group names by the JS identifier rules (`\u` escapes, astral letters), and a repeated
//   group name in different alternatives (ES2025);
//   patterns nesting groups deeper than `nestingLimit / 4` are rejected too (each group level costs
//   about four compile and release frames; documented deviation);
// - lookbehinds match backward, as ES does (their body is compiled in reverse);
// - the matcher is a backtracking VM with an explicit stack; counted repeats use counters (never
//   unrolled); an iteration that matches empty ends the loop (ES RepeatMatcher);
// - an exact memo of explored states (instruction, position, loop counters and iteration starts,
//   and the captures when the pattern has backreferences) prunes repeated work, so the classic
//   catastrophic patterns finish with JavaScript's answer;
// - a step budget linear in the input (`50_000 × (length + 1)`, at most 2,000,000 steps) bounds every
//   case, and so the memo (one packed key per branch point visited); an exhausted budget makes `test`
//   return nil and the rule passes (documented deviation).

/// A compiled JavaScript regular expression (no flags).
/// The deepest group nesting a pattern may use (deeper is rejected and the rule passes): 32 keeps a
/// nested pattern within 60% of a 512 KiB stack in unoptimized builds (48 does not fit 304 KiB).
let regexGroupNestingLimit = 32

struct JSRegExp: Sendable {
    private let program: [RxInst]
    private let groupCount: Int
    private let loops: [(min: Int, max: Int)]
    private let hasBackrefs: Bool
    /// For each instruction, the loops enclosing it (only their state can differ between visits).
    private let enclosing: [[Int]]
    /// The groups some backreference reads (only their captures matter to the rest of a match).
    private let readGroups: [Int]

    /// Nil when JavaScript would throw a SyntaxError for the pattern (or it nests too deep).
    init?(_ pattern: LangText) {
        var parser = RxParser(pattern.utf16)
        guard let parsed = parser.parse() else { return nil }
        var c = RxCompiler(names: parsed.names)
        c.emit(parsed.root)
        c.code.append(.match)
        program = c.code; groupCount = parsed.groups; loops = c.loops; hasBackrefs = parsed.hasBackrefs
        var enc = Array(repeating: [Int](), count: c.code.count)
        for (slot, range) in c.loopRanges.enumerated() { for pc in range { enc[pc].append(slot) } }
        enclosing = enc
        var read = Set<Int>()
        for inst in c.code { if case .backref(let gs, _, _) = inst { read.formUnion(gs) } }
        readGroups = read.sorted()
    }

    /// `test`: true or false, or nil when the step budget ran out.
    func test(_ input: LangText) -> Bool? {
        var vm = RxVM(program: program, input: input.utf16, groups: groupCount, loops: loops, enclosing: enclosing, readGroups: readGroups)
        return vm.search()
    }
}

// MARK: syntax tree

private indirect enum RxNode {
    /// `icase`, `dotAll` and `multiline` are the flags in effect where the atom appears (modifiers).
    case char(UInt16, icase: Bool)
    case any(dotAll: Bool)
    case set([ClosedRange<UInt16>], negated: Bool, icase: Bool)
    case start(multiline: Bool), end(multiline: Bool), wordBoundary(Bool)
    case backref([Int], icase: Bool)
    /// `\k<name>`, resolved to the groups of that name once the whole pattern is parsed.
    case namedRef([UInt32], icase: Bool)
    case group(Int?, RxNode)
    case look(behind: Bool, negate: Bool, RxNode)
    case seq([RxNode])
    case alt([RxNode])
    case loop(RxNode, min: Int, max: Int, greedy: Bool, firstGroup: Int, lastGroup: Int)
}

private let digitRanges: [ClosedRange<UInt16>] = [48...57]
private let wordRanges: [ClosedRange<UInt16>] = [48...57, 65...90, 95...95, 97...122]
private let spaceRanges: [ClosedRange<UInt16>] = [9...13, 32...32, 0xA0...0xA0, 0x1680...0x1680, 0x2000...0x200A,
                                                  0x2028...0x2029, 0x202F...0x202F, 0x205F...0x205F, 0x3000...0x3000, 0xFEFF...0xFEFF]
@inline(__always) private func isLineTerminatorUnit(_ u: UInt16) -> Bool { u == 10 || u == 13 || u == 0x2028 || u == 0x2029 }

/// ES Canonicalize under ignoreCase without u/v: the single-unit full uppercase mapping, unless that
/// maps a non-ASCII unit to ASCII (built once, on the first pattern that uses `i`).
private let canonicalTable: [UInt16] = {
    var t = [UInt16](repeating: 0, count: 0x10000)
    for c in 0..<0x10000 {
        t[c] = UInt16(c)
        guard let scalar = Unicode.Scalar(UInt32(c)) else { continue }
        let upper = Array(scalar.properties.uppercaseMapping.utf16)
        if upper.count == 1 && !(c >= 128 && upper[0] < 128) { t[c] = upper[0] }
    }
    return t
}()

/// Code units grouped by canonical value: the members of value v are `order[start[v] ..< start[v + 1]]`.
private let canonicalGroups: (start: [Int32], order: [UInt16]) = {
    var start = [Int32](repeating: 0, count: 0x10001)
    for c in 0..<0x10000 { start[Int(canonicalTable[c]) + 1] += 1 }
    for v in 1...0x10000 { start[v] += start[v - 1] }
    var fill = Array(start[0..<0x10000]), order = [UInt16](repeating: 0, count: 0x10000)
    for c in 0..<0x10000 { let v = Int(canonicalTable[c]); order[Int(fill[v])] = UInt16(c); fill[v] += 1 }
    return (start, order)
}()

@inline(__always) private func canonicalize(_ u: UInt16) -> UInt16 { canonicalTable[Int(u)] }

/// ES CharSetMatcher under ignoreCase: some member of the set has the canonical value of `u`.
private func canonicalIn(_ ranges: [ClosedRange<UInt16>], _ u: UInt16) -> Bool {
    let v = Int(canonicalize(u)), groups = canonicalGroups
    for k in Int(groups.start[v])..<Int(groups.start[v + 1]) {
        let m = groups.order[k]
        if ranges.contains(where: { $0.contains(m) }) { return true }
    }
    return false
}

private func complement(_ r: [ClosedRange<UInt16>]) -> [ClosedRange<UInt16>] {
    var out: [ClosedRange<UInt16>] = [], next: UInt32 = 0
    for x in r.sorted(by: { $0.lowerBound < $1.lowerBound }) {
        if UInt32(x.lowerBound) > next { out.append(UInt16(next)...(x.lowerBound - 1)) }
        next = max(next, UInt32(x.upperBound) + 1)
    }
    if next <= 0xFFFF { out.append(UInt16(next)...0xFFFF) }
    return out
}

private struct RxParser {
    let p: [UInt16]
    var i = 0
    var groupCount = 0
    var totalGroups = 0
    /// Each group name (code points: JS compares names by code point) with its groups and their
    /// (disjunction, alternative) paths.
    var names: [[UInt32]: [(index: Int, path: [Int])]] = [:]
    /// Names `\k<…>` refers to (a reference may come before its group).
    var referenced: [[UInt32]] = []
    var hasNamedGroups = false
    var hasBackrefs = false
    /// Modifier flags in effect: `i` 1, `m` 2, `s` 4.
    var flags = 0
    var disjunctions = 0
    init(_ p: [UInt16]) { self.p = p }

    var icase: Bool { flags & 1 != 0 }
    func chr(_ c: UInt16) -> RxNode { .char(c, icase: icase) }
    /// A class escape's set as a positive set (ES folds case before any negation).
    func escapeSet(_ r: [ClosedRange<UInt16>], _ negated: Bool) -> RxNode { .set(negated ? complement(r) : r, negated: false, icase: icase) }

    func at(_ k: Int) -> UInt16? { k < p.count ? p[k] : nil }

    /// Counts capture groups and finds group names ahead of parsing (backrefs may point forward).
    mutating func prescan() {
        var k = 0, inClass = false
        while k < p.count {
            let c = p[k]
            if c == 92 { k += 2; continue }
            if inClass { if c == 93 { inClass = false }; k += 1; continue }
            if c == 91 { inClass = true }
            else if c == 40 {
                if at(k + 1) != 63 { totalGroups += 1 }
                else if at(k + 2) == 60 && at(k + 3) != 61 && at(k + 3) != 33 {
                    totalGroups += 1; hasNamedGroups = true
                }
            }
            k += 1
        }
    }

    /// One open disjunction: its id, and the flags outside it (restored at its `)`).
    private struct Frame { var capture: Int?; var look: (behind: Bool, negate: Bool)?; var alts: [[RxNode]] = [[]]; var firstGroup: Int; var id: Int; var flags: Int }

    mutating func parse() -> (root: RxNode, groups: Int, hasBackrefs: Bool, names: [[UInt32]: [Int]])? {
        prescan()
        var stack: [Frame] = [Frame(capture: nil, look: nil, firstGroup: 1, id: 0, flags: 0)]
        func append(_ n: RxNode, _ stack: inout [Frame]) { stack[stack.count - 1].alts[stack[stack.count - 1].alts.count - 1].append(n) }
        // Whether the last atom may take a quantifier.
        var quantifiable = false
        while i < p.count {
            let c = p[i]
            switch c {
            case 124: // |
                stack[stack.count - 1].alts.append([]); i += 1; quantifiable = false
            case 40: // (
                if stack.count > regexGroupNestingLimit { return nil }
                i += 1
                disjunctions += 1
                var frame = Frame(capture: nil, look: nil, firstGroup: groupCount + 1, id: disjunctions, flags: flags)
                if at(i) == 63 {
                    switch at(i + 1) {
                    case 58: i += 2
                    case 61: frame.look = (false, false); i += 2
                    case 33: frame.look = (false, true); i += 2
                    case 60:
                        if at(i + 2) == 61 { frame.look = (true, false); i += 3 }
                        else if at(i + 2) == 33 { frame.look = (true, true); i += 3 }
                        else {
                            i += 2
                            guard let name = groupName() else { return nil }
                            groupCount += 1
                            guard declare(name, groupCount, path: stack.flatMap { [$0.id, $0.alts.count - 1] }) else { return nil }
                            frame.capture = groupCount
                        }
                    default:
                        i += 1
                        guard let f = modifiers() else { return nil }
                        flags = f
                    }
                } else { groupCount += 1; frame.capture = groupCount }
                frame.firstGroup = frame.capture ?? (groupCount + 1)
                stack.append(frame)
                quantifiable = false
            case 41: // )
                guard stack.count > 1 else { return nil }
                i += 1
                let f = stack.removeLast()
                flags = f.flags
                let body = f.alts.count == 1 ? RxNode.seq(f.alts[0]) : .alt(f.alts.map { .seq($0) })
                if let look = f.look {
                    append(.look(behind: look.behind, negate: look.negate, body), &stack)
                    quantifiable = !look.behind
                } else {
                    append(.group(f.capture, body), &stack)
                    quantifiable = true
                }
                // remember the group range for loops over it
                lastGroupRange = (f.firstGroup, groupCount)
            case 42, 43, 63: // * + ?
                guard quantifiable else { return nil }
                i += 1
                let (mn, mx) = c == 42 ? (0, Int.max) : (c == 43 ? (1, Int.max) : (0, 1))
                applyQuantifier(mn, mx, &stack)
                quantifiable = false
            case 123: // {
                if let (mn, mx, len) = bracedQuantifier(i) {
                    guard quantifiable else { return nil }
                    if mx < mn { return nil }
                    i += len
                    applyQuantifier(mn, mx, &stack)
                    quantifiable = false
                } else {
                    append(chr(c), &stack); i += 1; quantifiable = true; lastGroupRange = nil
                }
            case 91: // [
                guard let set = classAtom() else { return nil }
                append(set, &stack); quantifiable = true; lastGroupRange = nil
            case 46: append(.any(dotAll: flags & 4 != 0), &stack); i += 1; quantifiable = true; lastGroupRange = nil
            case 94: append(.start(multiline: flags & 2 != 0), &stack); i += 1; quantifiable = false
            case 36: append(.end(multiline: flags & 2 != 0), &stack); i += 1; quantifiable = false
            case 92:
                guard let (node, q) = escapeAtom() else { return nil }
                append(node, &stack); quantifiable = q; lastGroupRange = nil
            default:
                append(chr(c), &stack); i += 1; quantifiable = true; lastGroupRange = nil
            }
        }
        guard stack.count == 1 else { return nil }
        var resolved: [[UInt32]: [Int]] = [:]
        for (name, groups) in names { resolved[name] = groups.map(\.index) }
        for name in referenced where resolved[name] == nil { return nil }
        let f = stack[0]
        let root: RxNode = f.alts.count == 1 ? .seq(f.alts[0]) : .alt(f.alts.map { .seq($0) })
        return (.group(0, root), groupCount, hasBackrefs, resolved)
    }

    /// `(?ims-ims:` after `(?`: the flags inside the group, or nil on a SyntaxError.
    private mutating func modifiers() -> Int? {
        var add = 0, remove = 0, seenDash = false
        while true {
            guard let c = at(i) else { return nil }
            let bit = c == 105 ? 1 : c == 109 ? 2 : c == 115 ? 4 : 0
            if bit != 0 {
                if (add | remove) & bit != 0 { return nil }
                if seenDash { remove |= bit } else { add |= bit }
                i += 1; continue
            }
            if c == 45 && !seenDash { seenDash = true; i += 1; continue }
            if c == 58 { break }
            return nil
        }
        if seenDash && add == 0 && remove == 0 { return nil }
        i += 1
        return (flags | add) & ~remove
    }

    /// ES2025: a name may repeat only where the groups cannot both participate (different
    /// alternatives of one disjunction).
    private mutating func declare(_ name: [UInt32], _ index: Int, path: [Int]) -> Bool {
        for other in names[name] ?? [] where mightBothParticipate(other.path, path) { return false }
        names[name, default: []].append((index, path))
        return true
    }

    private func mightBothParticipate(_ a: [Int], _ b: [Int]) -> Bool {
        var k = 0
        while k + 1 < a.count && k + 1 < b.count {
            if a[k] != b[k] { return true }
            if a[k + 1] != b[k + 1] { return false }
            k += 2
        }
        return true
    }

    private var lastGroupRange: (Int, Int)? = nil

    private mutating func applyQuantifier(_ mn: Int, _ mx: Int, _ stack: inout [Frame]) {
        var greedy = true
        if at(i) == 63 { greedy = false; i += 1 }
        let top = stack.count - 1, alt = stack[top].alts.count - 1
        let atom = stack[top].alts[alt].removeLast()
        let range = lastGroupRange ?? (1, 0)
        stack[top].alts[alt].append(.loop(atom, min: mn, max: mx, greedy: greedy, firstGroup: range.0, lastGroup: range.1))
        lastGroupRange = nil
    }

    /// `{n}`, `{n,}`, `{n,m}` at `k`: (min, max, length), or nil when it is a literal `{` (Annex B).
    private func bracedQuantifier(_ k: Int) -> (Int, Int, Int)? {
        var j = k + 1
        func number() -> Int? {
            let s = j
            var n = 0
            while let d = at(j), isDigitUnit(d) { n = n > Int.max / 20 ? Int.max / 2 : n * 10 + Int(d - 48); j += 1 }
            return j > s ? n : nil
        }
        guard let mn = number() else { return nil }
        var mx = mn
        if at(j) == 44 {
            j += 1
            mx = number() ?? Int.max
        }
        guard at(j) == 125 else { return nil }
        return (mn, mx, j + 1 - k)
    }

    /// A group name after `<`, through `>` (JS RegExpIdentifierName: ID_Start then ID_Continue, `$`,
    /// `_`, ZWNJ/ZWJ, `\u` escapes), as code points; nil on a SyntaxError.
    private mutating func groupName() -> [UInt32]? {
        var cps: [UInt32] = []
        while true {
            guard let c = at(i) else { return nil }
            if c == 62 { break }
            var cp: UInt32
            if c == 92 {
                guard at(i + 1) == 117 else { return nil }
                i += 2
                guard let v = unicodeEscapeInName() else { return nil }
                cp = v
            } else if c >= 0xD800 && c <= 0xDBFF, let t = at(i + 1), t >= 0xDC00 && t <= 0xDFFF {
                cp = 0x10000 + (UInt32(c - 0xD800) << 10) + UInt32(t - 0xDC00); i += 2
            } else { cp = UInt32(c); i += 1 }
            guard let scalar = Unicode.Scalar(cp) else { return nil }
            let ok = cps.isEmpty
                ? (cp == 0x24 || cp == 0x5F || scalar.properties.isIDStart)
                : (cp == 0x24 || cp == 0x200C || cp == 0x200D || scalar.properties.isIDContinue)
            guard ok else { return nil }
            cps.append(cp)
        }
        guard !cps.isEmpty else { return nil }
        i += 1
        return cps
    }

    /// After `\u` in a group name: `{hex}`, `XXXX`, or a `\uLEAD\uTRAIL` pair.
    private mutating func unicodeEscapeInName() -> UInt32? {
        if at(i) == 123 {
            i += 1
            var v: UInt32 = 0, digits = 0
            while at(i) != 125 {
                guard let d = hexValue(i, 1) else { return nil }
                v = v * 16 + UInt32(d)
                if v > 0x10FFFF { return nil }
                digits += 1; i += 1
            }
            guard digits > 0 else { return nil }
            i += 1
            return v
        }
        guard let v = hexValue(i, 4) else { return nil }
        i += 4
        if v >= 0xD800 && v <= 0xDBFF && at(i) == 92 && at(i + 1) == 117, let t = hexValue(i + 2, 4), t >= 0xDC00 && t <= 0xDFFF {
            i += 6
            return 0x10000 + (UInt32(v - 0xD800) << 10) + UInt32(t - 0xDC00)
        }
        return UInt32(v)
    }

    private func hexValue(_ from: Int, _ count: Int) -> UInt16? {
        guard from + count <= p.count else { return nil }
        var v: UInt16 = 0
        for k in from..<(from + count) {
            let c = p[k]
            let d: UInt16
            if isDigitUnit(c) { d = c - 48 } else if c >= 97 && c <= 102 { d = c - 87 } else if c >= 65 && c <= 70 { d = c - 55 } else { return nil }
            v = v * 16 + d
        }
        return v
    }

    /// Escapes shared by atoms and classes: (code unit) for a character escape.
    private mutating func characterEscape(inClass: Bool) -> UInt16? {
        let e = p[i]
        switch e {
        case 102: i += 1; return 12
        case 110: i += 1; return 10
        case 114: i += 1; return 13
        case 116: i += 1; return 9
        case 118: i += 1; return 11
        case 99:
            if let x = at(i + 1), isAlphaUnit(x) && x != 95 || (inClass && (isDigitUnit(x) || x == 95)) { i += 2; return x % 32 }
            return 92 // `\c` without a letter: a literal backslash (the c is read next)
        case 120: if let v = hexValue(i + 1, 2) { i += 3; return v }; i += 1; return 120
        case 117: if let v = hexValue(i + 1, 4) { i += 5; return v }; i += 1; return 117
        case 48...55:
            // Legacy octal (Annex B): up to three digits, value at most 0o377.
            var v: UInt16 = 0, n = 0
            while n < 3, let d = at(i), d >= 48 && d <= 55, v * 8 + (d - 48) <= 255 { v = v * 8 + (d - 48); i += 1; n += 1 }
            return v
        default: i += 1; return e
        }
    }

    /// An escape outside a class: (node, quantifiable), or nil on a SyntaxError.
    private mutating func escapeAtom() -> (RxNode, Bool)? {
        i += 1
        guard let e = at(i) else { return nil }
        switch e {
        case 100: i += 1; return (escapeSet(digitRanges, false), true)
        case 68: i += 1; return (escapeSet(digitRanges, true), true)
        case 119: i += 1; return (escapeSet(wordRanges, false), true)
        case 87: i += 1; return (escapeSet(wordRanges, true), true)
        case 115: i += 1; return (escapeSet(spaceRanges, false), true)
        case 83: i += 1; return (escapeSet(spaceRanges, true), true)
        case 98: i += 1; return (.wordBoundary(true), false)
        case 66: i += 1; return (.wordBoundary(false), false)
        case 107:
            if hasNamedGroups {
                guard at(i + 1) == 60 else { return nil }
                i += 2
                guard let name = groupName() else { return nil }
                hasBackrefs = true
                referenced.append(name)
                return (.namedRef(name, icase: icase), true)
            }
            i += 1; return (chr(107), true)
        case 49...57:
            var j = i, n = 0
            while let d = at(j), isDigitUnit(d) { n = min(n * 10 + Int(d - 48), 1_000_000); j += 1 }
            if n <= totalGroups { i = j; hasBackrefs = true; return (.backref([n], icase: icase), true) }
            if e >= 56 { i += 1; return (chr(e), true) }
            return (chr(characterEscape(inClass: false)!), true)
        case 48:
            if let d = at(i + 1), isDigitUnit(d) { return (chr(characterEscape(inClass: false)!), true) }
            i += 1; return (chr(0), true)
        default: return (chr(characterEscape(inClass: false)!), true)
        }
    }

    /// `[...]`.
    private mutating func classAtom() -> RxNode? {
        i += 1
        var negated = false
        if at(i) == 94 { negated = true; i += 1 }
        var ranges: [ClosedRange<UInt16>] = []
        // One class atom: a single unit, or a class escape's ranges.
        func atom(_ me: inout RxParser) -> (UInt16?, [ClosedRange<UInt16>])? {
            guard let c = me.at(me.i) else { return nil }
            if c != 92 { me.i += 1; return (c, []) }
            me.i += 1
            guard let e = me.at(me.i) else { return nil }
            switch e {
            case 100: me.i += 1; return (nil, digitRanges)
            case 68: me.i += 1; return (nil, complement(digitRanges))
            case 119: me.i += 1; return (nil, wordRanges)
            case 87: me.i += 1; return (nil, complement(wordRanges))
            case 115: me.i += 1; return (nil, spaceRanges)
            case 83: me.i += 1; return (nil, complement(spaceRanges))
            case 98: me.i += 1; return (8, [])
            case 45: me.i += 1; return (45, [])
            case 56, 57: me.i += 1; return (e, [])
            case 107 where me.hasNamedGroups: return nil // `\k` in a class is a SyntaxError with named groups
            default: return (me.characterEscape(inClass: true), [])
            }
        }
        while true {
            guard let c = at(i) else { return nil }
            if c == 93 { i += 1; break }
            guard let (lo, loSet) = atom(&self) else { return nil }
            if at(i) == 45, let after = at(i + 1), after != 93 {
                i += 1
                guard let (hi, hiSet) = atom(&self) else { return nil }
                if let lo, let hi {
                    if lo > hi { return nil }
                    ranges.append(lo...hi)
                } else {
                    // Annex B: a class escape in a range is a union with "-".
                    if let lo { ranges.append(lo...lo) }
                    if let hi { ranges.append(hi...hi) }
                    ranges += loSet + hiSet
                    ranges.append(45...45)
                }
            } else {
                if let lo { ranges.append(lo...lo) }
                ranges += loSet
            }
        }
        return .set(ranges, negated: negated, icase: icase)
    }
}

// MARK: program

private enum RxInst {
    /// Character instructions and backreferences carry their direction (`back` inside a lookbehind).
    /// Under `icase` a character holds its canonical value and a set matches by canonical value.
    case char(UInt16, icase: Bool, back: Bool)
    case any(dotAll: Bool, back: Bool)
    case set([ClosedRange<UInt16>], Bool, icase: Bool, back: Bool)
    case start(multiline: Bool), end(multiline: Bool), wordBoundary(Bool)
    case split(Int, Int)
    case jmp(Int)
    case save(Int)
    case resetCaptures(Int, Int)
    /// The groups a backreference may read (several for a repeated name; at most one participates).
    case backref([Int], icase: Bool, back: Bool)
    /// A lookaround over the sub-program `[pc + 1, end)`, which ends with `lookEnd`.
    case look(behind: Bool, negate: Bool, end: Int)
    case lookEnd
    case loopInit(Int)
    /// Decide whether to run another iteration of loop `slot` (body at pc + 1) or leave to `exit`.
    case loopEnter(slot: Int, exit: Int, greedy: Bool)
    case loopEnd(slot: Int, enter: Int)
    case loopExit(Int)
    case match
}

private struct RxCompiler {
    let names: [[UInt32]: [Int]]
    var code: [RxInst] = []
    var loops: [(min: Int, max: Int)] = []
    /// Each loop's instruction range (loopEnter ... loopExit).
    var loopRanges: [ClosedRange<Int>] = []

    mutating func emit(_ n: RxNode, back: Bool = false) {
        switch n {
        case .char(let c, let icase): code.append(.char(icase ? canonicalize(c) : c, icase: icase, back: back))
        case .any(let dotAll): code.append(.any(dotAll: dotAll, back: back))
        case .set(let r, let neg, let icase): code.append(.set(r, neg, icase: icase, back: back))
        case .start(let m): code.append(.start(multiline: m))
        case .end(let m): code.append(.end(multiline: m))
        case .wordBoundary(let b): code.append(.wordBoundary(b))
        case .backref(let gs, let icase): code.append(.backref(gs, icase: icase, back: back))
        case .namedRef(let name, let icase): code.append(.backref(names[name] ?? [], icase: icase, back: back))
        case .group(let g, let body):
            // Backward, the group's end is reached first.
            if let g { code.append(.save(back ? 2 * g + 1 : 2 * g)) }
            emit(body, back: back)
            if let g { code.append(.save(back ? 2 * g : 2 * g + 1)) }
        case .look(let behind, let negate, let body):
            let at = code.count
            code.append(.lookEnd)
            emit(body, back: behind)
            code.append(.lookEnd)
            code[at] = .look(behind: behind, negate: negate, end: code.count)
        case .seq(let items): for x in (back ? items.reversed() : items) { emit(x, back: back) }
        case .alt(let options):
            var jumps: [Int] = []
            for (k, o) in options.enumerated() {
                if k < options.count - 1 {
                    let split = code.count
                    code.append(.split(split + 1, 0))
                    emit(o, back: back)
                    jumps.append(code.count)
                    code.append(.jmp(0))
                    code[split] = .split(split + 1, code.count)
                } else { emit(o, back: back) }
            }
            for j in jumps { code[j] = .jmp(code.count) }
        case .loop(let body, let mn, let mx, let greedy, let first, let last):
            let slot = loops.count
            loops.append((mn, mx))
            code.append(.loopInit(slot))
            let enter = code.count
            code.append(.loopEnter(slot: slot, exit: 0, greedy: greedy))
            if first <= last { code.append(.resetCaptures(first, last)) }
            emit(body, back: back)
            code.append(.loopEnd(slot: slot, enter: enter))
            code[enter] = .loopEnter(slot: slot, exit: code.count, greedy: greedy)
            code.append(.loopExit(slot))
            if loopRanges.count <= slot { loopRanges.append(contentsOf: Array(repeating: 0...0, count: slot + 1 - loopRanges.count)) }
            loopRanges[slot] = enter...(code.count - 1)
        }
    }
}

// MARK: matcher

private struct RxState {
    var pc: Int
    var pos: Int
    var caps: [Int]
    var counts: [Int]
    var starts: [Int]
}

/// A packed memo key: instruction, position, loop counters and iteration starts, and the captures
/// when a backreference can read them (one allocation per entry).
private struct RxKey: Hashable { let packed: [Int] }

private struct RxVM {
    let program: [RxInst]
    let input: [UInt16]
    let groups: Int
    let loops: [(min: Int, max: Int)]
    let enclosing: [[Int]]
    let readGroups: [Int]
    /// Work units: one per instruction, plus the size of every state copy and memo key, the units a
    /// backreference compares and the captures a loop resets (so the budget bounds time and memory).
    var budget: Int
    var exhausted = false
    let stateSize: Int

    init(program: [RxInst], input: [UInt16], groups: Int, loops: [(min: Int, max: Int)], enclosing: [[Int]], readGroups: [Int]) {
        self.program = program; self.input = input; self.groups = groups; self.loops = loops
        self.enclosing = enclosing; self.readGroups = readGroups
        budget = min(50_000 * (input.count + 1), 2_000_000)
        stateSize = 2 * (groups + 1) + 2 * loops.count
    }

    func isWord(_ k: Int) -> Bool { k >= 0 && k < input.count && isWordUnit(input[k]) }
    /// A backreference comparison (by canonical value under `icase`).
    func sameUnits(_ from: Int, _ at: Int, _ len: Int, _ icase: Bool) -> Bool {
        if !icase { return input[from..<(from + len)].elementsEqual(input[at..<(at + len)]) }
        for k in 0..<len where canonicalize(input[from + k]) != canonicalize(input[at + k]) { return false }
        return true
    }
    /// The unit the next match step reads: at `pos` going forward, before it going backward.
    func unit(_ pos: Int, _ back: Bool) -> UInt16? {
        if back { return pos > 0 ? input[pos - 1] : nil }
        return pos < input.count ? input[pos] : nil
    }

    /// The state that decides the rest of the match: instruction, position, the enclosing loops'
    /// counters (capped where more iterations cannot matter) and iteration starts, and the captures a
    /// backreference reads. Loops not enclosing `pc` are always reset there, so leaving them out is exact.
    func key(_ s: RxState) -> RxKey {
        var l: [Int] = [s.pc, s.pos]
        let loopsHere = enclosing[s.pc]
        l.reserveCapacity(2 + loopsHere.count * 2 + readGroups.count * 2)
        for k in loopsHere {
            let bound = loops[k], c = s.counts[k]
            let capped = c < bound.min ? c : (bound.max == Int.max ? bound.min : min(c, bound.min + input.count + 1))
            l.append(capped); l.append(s.starts[k])
        }
        for g in readGroups { l.append(s.caps[2 * g]); l.append(s.caps[2 * g + 1]) }
        return RxKey(packed: l)
    }

    mutating func search() -> Bool? {
        var seen = Set<RxKey>()
        let initial = RxState(pc: 0, pos: 0, caps: Array(repeating: -1, count: 2 * (groups + 1)),
                              counts: Array(repeating: 0, count: loops.count), starts: Array(repeating: -1, count: loops.count))
        for start in 0...input.count {
            var s = initial
            s.pos = start
            if run(s, stopPC: nil, seen: &seen) != nil { return true }
            if exhausted { return nil }
        }
        return false
    }

    /// Runs from `state` until `match` (or, for a lookaround, its `lookEnd` at `stopPC`; a lookbehind
    /// Returns the final state, or nil when no path matches.
    mutating func run(_ state: RxState, stopPC: Int?, seen: inout Set<RxKey>) -> RxState? {
        var stack: [RxState] = [state]
        while var s = stack.popLast() {
            while true {
                budget -= 1
                if budget < 0 { exhausted = true; return nil }
                let inst = program[s.pc]
                // Only branch points are memoized: every other state leads to exactly one next state.
                var fresh = true
                switch inst {
                case .split, .loopEnter:
                    let k = key(s)
                    budget -= k.packed.count
                    fresh = seen.insert(k).inserted
                default: break
                }
                if !fresh { break }
                switch inst {
                case .match: return s
                case .lookEnd:
                    if s.pc == stopPC { return s }
                    s.pc += 1; continue
                case .char(let c, let icase, let back):
                    guard let u = unit(s.pos, back), (icase ? canonicalize(u) : u) == c else { break }
                    s.pos += back ? -1 : 1; s.pc += 1; continue
                case .any(let dotAll, let back):
                    guard let u = unit(s.pos, back), dotAll || !isLineTerminatorUnit(u) else { break }
                    s.pos += back ? -1 : 1; s.pc += 1; continue
                case .set(let ranges, let negated, let icase, let back):
                    guard let u = unit(s.pos, back), (icase ? canonicalIn(ranges, u) : ranges.contains(where: { $0.contains(u) })) != negated else { break }
                    s.pos += back ? -1 : 1; s.pc += 1; continue
                case .start(let m): guard s.pos == 0 || (m && isLineTerminatorUnit(input[s.pos - 1])) else { break }; s.pc += 1; continue
                case .end(let m): guard s.pos == input.count || (m && isLineTerminatorUnit(input[s.pos])) else { break }; s.pc += 1; continue
                case .wordBoundary(let want):
                    guard (isWord(s.pos - 1) != isWord(s.pos)) == want else { break }
                    s.pc += 1; continue
                case .split(let a, let b):
                    budget -= stateSize
                    var alt = s
                    alt.pc = b
                    stack.append(alt)
                    s.pc = a; continue
                case .jmp(let t): s.pc = t; continue
                case .save(let k): s.caps[k] = s.pos; s.pc += 1; continue
                case .resetCaptures(let lo, let hi):
                    budget -= hi - lo + 1
                    for g in lo...hi where 2 * g + 1 < s.caps.count { s.caps[2 * g] = -1; s.caps[2 * g + 1] = -1 }
                    s.pc += 1; continue
                case .backref(let gs, let icase, let back):
                    // With a repeated name at most one of the groups has participated.
                    var a = -1, b = -1
                    for g in gs where s.caps[2 * g] >= 0 && s.caps[2 * g + 1] >= 0 { a = s.caps[2 * g]; b = s.caps[2 * g + 1]; break }
                    budget -= gs.count
                    if a < 0 { s.pc += 1; continue }
                    let len = b - a
                    // A comparison reads up to `len` units: charged, so the budget bounds time.
                    budget -= len
                    if budget < 0 { exhausted = true; return nil }
                    if back {
                        guard s.pos - len >= 0, sameUnits(a, s.pos - len, len, icase) else { break }
                        s.pos -= len
                    } else {
                        guard s.pos + len <= input.count, sameUnits(a, s.pos, len, icase) else { break }
                        s.pos += len
                    }
                    s.pc += 1; continue
                case .look(_, let negate, let end):
                    // A lookaround is atomic: its first match decides (a lookbehind runs backward).
                    // Entering copies the state and leaving copies the captures back: both charged.
                    budget -= 2 * stateSize
                    var sub = Set<RxKey>()
                    var t = s
                    t.pc += 1
                    let found = run(t, stopPC: end - 1, seen: &sub)
                    if exhausted { return nil }
                    if negate {
                        guard found == nil else { break }
                        s.pc = end; continue
                    }
                    guard let f = found else { break }
                    s.caps = f.caps; s.pc = end; continue
                case .loopInit(let k): s.counts[k] = 0; s.starts[k] = -1; s.pc += 1; continue
                case .loopEnter(let k, let exit, let greedy):
                    let count = s.counts[k], bound = loops[k]
                    var body = s
                    body.starts[k] = s.pos; body.pc += 1
                    if count < bound.min { s = body; continue }
                    var leave = s
                    leave.pc = exit
                    if count >= bound.max { s = leave; continue }
                    budget -= stateSize
                    if greedy { stack.append(leave); s = body } else { stack.append(body); s = leave }
                    continue
                case .loopEnd(let k, let enter):
                    if s.counts[k] >= loops[k].min && s.pos == s.starts[k] { break }
                    s.counts[k] += 1; s.pc = enter; continue
                case .loopExit(let k): s.counts[k] = 0; s.starts[k] = -1; s.pc += 1; continue
                }
                break
            }
        }
        return nil
    }
}

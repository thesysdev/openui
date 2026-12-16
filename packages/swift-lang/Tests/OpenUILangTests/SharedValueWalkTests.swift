// A statement used twice is one shared value, so `s1 = [s0, s0]`, `s2 = [s1, s1]`, ... stands for 2^n
// values in n short lines (review A2). Every walk of a value is bounded by its distinct containers or
// by a size budget, never by the expanded size.
import Foundation
@testable import OpenUILang
import Testing

/// `[[...[leaf, leaf]...], [...]]`, `depth` levels of one shared array.
private func chain(_ depth: Int, _ leaf: PropValue = .number(1)) -> PropValue {
    var v = PropValue.list([leaf])
    for _ in 0..<depth { v = .list([v, v]) }
    return v
}

private func seconds(_ body: () -> Void) -> Double {
    let t0 = Date()
    body()
    return Date().timeIntervalSince(t0)
}

@Test func equalityComparesEachSharedPairOnce() {
    let a = chain(23), b = chain(23)
    var equal = false
    let t = seconds { equal = a == b }
    #expect(equal)
    #expect(t < 1, "\(t) s")
    let c = chain(23, .number(2))
    #expect(a != c)
}

@Test func jsonOfASharedValueIsCut() {
    let v = chain(23)
    var text = ""
    let t = seconds { text = v.json().string }
    #expect(t < 10, "\(t) s")
    #expect(text.utf16.count < maxEvaluationStringUnits + 1_000)
    #expect(text.hasPrefix("[[[[") && text.hasSuffix("null]"))
    #expect((try? PropValue(json: LangText(text))) != nil, "still valid JSON")
    #expect(chain(2).json().string == "[[[1],[1]],[[1],[1]]]")
}

@Test func stableStringifyOfASharedValueIsCut() {
    let v = PropValue.record([("a", chain(23))])
    var text = ""
    let t = seconds { text = stableStringify(v) }
    #expect(t < 10, "\(t) s")
    #expect(text.utf16.count < maxEvaluationStringUnits + 1_000)
    #expect(stableStringify(.record([("b", .number(1)), ("a", chain(1))])) == #"{"a":[[1],[1]],"b":1}"#)
}

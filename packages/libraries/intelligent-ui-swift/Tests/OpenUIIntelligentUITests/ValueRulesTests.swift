// Color, Length, Radius and spacing against upstream's own helpers: the
// fixture's `cases` are upstream's fg, bg, size, radius and space from
// shared/props.ts, run on inputs taken from that source (every token, every
// word and character its CSS guard refuses, the whitespace JavaScript's
// trim and \s know, each unit size accepts, and the near misses of each).
// Each input goes through the runtime's own decoding to the prop's type
// first (a number is not a Color, a list is not a Length), as a model's
// value does, then through the rule.
import Foundation
import OpenUI
@_spi(OpenUIIntelligentUIParts) @testable import OpenUIIntelligentUI
import Testing

private struct Case {
    let input: Any
    let output: String?
}

private func cases(_ helper: String) throws -> [Case] {
    let all = try #require(try themeFixture()["cases"] as? [String: Any])
    let items = try #require(all[helper] as? [[String: Any]], "no \(helper) cases")
    return items.map { Case(input: $0["input"] ?? NSNull(), output: $0["output"] as? String) }
}

/// The input as the model's value.
private func value(_ input: Any) -> OpenUIValue {
    guard let data = try? JSONSerialization.data(withJSONObject: [input]),
          let list = try? OpenUIValue(json: String(decoding: data, as: UTF8.self)).arrayValue, let first = list.first else {
        Issue.record("cannot read the fixture input \(input)")
        return .null
    }
    return first
}

/// Upstream's tokens.ts text for each token, to tell a token result from raw CSS.
private func tokenText() throws -> [String: String] {
    (try themeFixture()["tokens"] as? [String: Any] ?? [:]).compactMapValues { $0 as? String }
}

/// What upstream's fg or bg gave, in this library's terms.
private func expectedColor(_ output: String?, tokens: [String: String]) -> ColorValue? {
    guard let output else { return nil }
    if let name = tokens.first(where: { $0.value == output })?.key {
        guard let token = ColorToken(rawValue: name) else {
            Issue.record("upstream gave token \(name), which ColorToken lacks")
            return nil
        }
        return .token(token)
    }
    return .css(output)
}

/// What upstream's size gave (`12px`, `50%`, `auto`), in this library's terms.
private func expectedLength(_ output: String?) -> Length? {
    guard let output else { return nil }
    if output == "auto" { return .auto }
    for (unit, make) in [("px", Length.points), ("rem", Length.rem), ("em", Length.em), ("%", Length.percent),
                         ("vh", Length.vh), ("vw", Length.vw), ("fr", Length.fr)] as [(String, (Double) -> Length)]
        where output.hasSuffix(unit) {
        if let n = Double(output.dropLast(unit.count)) { return make(n) }
    }
    Issue.record("cannot read upstream's length \(output)")
    return nil
}

private func describe(_ v: Any) -> String { value(v).jsonString }

@Suite @MainActor struct ValueRulesTests {
    @Test func colorAcceptsAndRejectsExactlyWhatUpstreamsFgDoes() throws {
        let tokens = try tokenText()
        let all = try cases("fg")
        #expect(all.count > 100)
        for c in all {
            #expect(ColorValue.foreground(OIUColor._openUIMake(value(c.input))) == expectedColor(c.output, tokens: tokens),
                    "fg(\(describe(c.input)))")
        }
    }

    @Test func backgroundAcceptsAndRejectsExactlyWhatUpstreamsBgDoes() throws {
        let tokens = try tokenText()
        for c in try cases("bg") {
            #expect(ColorValue.background(OIUColor._openUIMake(value(c.input))) == expectedColor(c.output, tokens: tokens),
                    "bg(\(describe(c.input)))")
        }
    }

    @Test func lengthAcceptsAndRejectsExactlyWhatUpstreamsSizeDoes() throws {
        let all = try cases("size")
        #expect(all.count > 50)
        for c in all {
            #expect(Length(OIULength._openUIMake(value(c.input))) == expectedLength(c.output), "size(\(describe(c.input)))")
        }
    }

    @Test func radiusAcceptsAndRejectsExactlyWhatUpstreamsRadiusDoes() throws {
        let tokens = try tokenText()
        for c in try cases("radius") {
            let expected: Radius?
            if let output = c.output, let name = tokens.first(where: { $0.value == output })?.key {
                let word = name.replacingOccurrences(of: "radius", with: "").lowercased()
                expected = try .token(#require(RadiusToken(rawValue: word)))
            } else if case let .points(p)? = expectedLength(c.output) {
                expected = .points(p)
            } else {
                expected = nil
            }
            #expect(Radius(OIURadius._openUIMake(value(c.input))) == expected, "radius(\(describe(c.input)))")
        }
    }

    @Test func overflowingSpacingDropsTheDeclaration() {
        #expect(Spacing.points(4.5e307) == nil)
        #expect(Spacing.points(4e307) == 1.6e308)
    }

    @Test func spacingIsUpstreamsFourPointSteps() throws {
        for c in try cases("space") {
            let expected = expectedLength(c.output).flatMap { if case let .points(p) = $0 { p } else { nil } }
            // gap and padding are `Double?` props: the runtime reads a number only.
            #expect(Spacing.points(value(c.input).numberValue) == expected, "space(\(describe(c.input)))")
        }
    }

    @Test func aTypedValueReadsByItsRule() {
        #expect(ColorValue.foreground(.value("ink")) == .token(.ink))
        #expect(ColorValue.background(.value("danger")) == .token(.dangerSoft))
        #expect(ColorValue.foreground(.value("url(x)")) == nil)
        #expect(ColorValue.foreground(nil) == nil)
        #expect(Length(.px(-4)) == .points(0))
        #expect(Length(.css("50%")) == .percent(50))
        #expect(Radius(.word(.lg)) == .token(.lg))
        #expect(Radius(.word(.full)) == .points(999))
        #expect(Spacing.points(3) == 12)
    }

    @Test func aLengthTooLongForADoubleStaysFinite() {
        let digits = String(repeating: "9", count: 400)
        #expect(Length(.css(digits)) == .points(.greatestFiniteMagnitude))
        #expect(Length(.css(digits + "%")) == .percent(.greatestFiniteMagnitude))
    }
}

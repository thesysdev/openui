// The inline language in components/Markdown/markdownBlocks.tsx. A token's
// first matching delimiter wins, and code is literal. HTML is ordinary text.
import Foundation

@_spi(OpenUIIntelligentUIParts) public enum InlineText {
    /// Token boundaries before nested styles are combined into native runs.
    public enum Event: Equatable {
        case text(String)
        case open(InlinePresentationIntent, target: String?)
        case close
    }

    private struct Token {
        let body: Range<String.Index>
        let end: String.Index
        let intent: InlinePresentationIntent
        var destination: Range<String.Index>?
    }

    // Look ahead once per delimiter, even for a long line of unmatched "[".
    // Indices come from the same scalar view, so a delimiter can precede a
    // combining mark without losing either scalar.
    private static func tokens(_ text: String) -> [String.Index: Token] {
        let s = text.unicodeScalars
        var result: [String.Index: Token] = [:]
        var next: [Unicode.Scalar: String.Index] = [:]
        var nextURLStop = s.endIndex
        var linkSuffix: Token?
        for i in s.indices.reversed() {
            let c = s[i], after = s.index(after: i)
            if c == "\n" { next.removeAll(keepingCapacity: true); linkSuffix = nil }
            if c == ")" || JSWhitespace.isWhitespace(c) { nextURLStop = i }
            if c == "]" {
                linkSuffix = nil
                if after < s.endIndex, s[after] == "(" {
                    let start = s.index(after: after)
                    if start < nextURLStop, nextURLStop < s.endIndex, s[nextURLStop] == ")" {
                        linkSuffix = Token(body: i..<i, end: s.index(after: nextURLStop), intent: [],
                                          destination: start..<nextURLStop)
                    }
                }
            } else if c == "[", let link = linkSuffix, after < link.body.lowerBound {
                result[i] = Token(body: after..<link.body.lowerBound, end: link.end, intent: [], destination: link.destination)
            } else if c == "*" || c == "_" || c == "~" || c == "`" {
                if c != "`", after < s.endIndex, s[after] == c,
                   let close = nextDoubleBodyEnd(s, after: after, delimiter: c) {
                    result[i] = Token(body: s.index(after: after)..<close, end: s.index(close, offsetBy: 2),
                                      intent: c == "~" ? .strikethrough : .stronglyEmphasized)
                } else if let end = next[c], after < end,
                          c == "`" || (c != "~" && !JSWhitespace.isWhitespace(s[after])) {
                    result[i] = Token(body: after..<end, end: s.index(after: end), intent: c == "`" ? .code : .emphasized)
                }
                next[c] = i
            }
        }
        return result
    }

    private static func nextDoubleBodyEnd(_ s: String.UnicodeScalarView, after: String.Index,
                                          delimiter: Unicode.Scalar) -> String.Index? {
        let start = s.index(after: after)
        guard start < s.endIndex, s[start] != delimiter,
              let close = s[start...].firstIndex(where: { $0 == delimiter || $0 == "\n" }),
              s[close] == delimiter else { return nil }
        let second = s.index(after: close)
        return second < s.endIndex && s[second] == delimiter ? close : nil
    }

    // CSS collapses whitespace after markup has been parsed. Preserve the
    // attributes of the first space and trim spaces at either end of a line.
    static func whitespace(_ value: AttributedString, preserveLines: Bool) -> AttributedString {
        var result = AttributedString()
        var space: AttributeContainer?
        var atStart = true
        for run in value.runs {
            let chars = value[run.range].characters
            var start = chars.startIndex
            func appendWord(through end: AttributedString.Index) {
                guard start < end else { return }
                if let space { result.append(AttributedString(" ", attributes: space)) }
                space = nil
                result.append(AttributedString(value[start..<end]))
                atStart = false
            }
            for i in chars.indices {
                let c = chars[i]
                let newline = c == "\r" || c == "\n" || c == "\r\n"
                guard newline || c == " " || c == "\t" || c == "\u{c}" else { continue }
                appendWord(through: i)
                if preserveLines && newline {
                    result.append(AttributedString("\n", attributes: run.attributes))
                    atStart = true
                    space = nil
                } else if !atStart && space == nil {
                    space = run.attributes
                }
                start = chars.index(after: i)
            }
            appendWord(through: chars.endIndex)
        }
        return result
    }

    private final class Parsed: Sendable {
        let value: AttributedString
        init(_ value: AttributedString) { self.value = value }
    }

    /// Parsed words by their exact bytes (NSString compares UTF-16 code units, not canonical
    /// equivalence). Text leaves parse in `body`, and a streamed list or paragraph draws the same
    /// words again on every chunk.
    @MainActor private static let parsed: NSCache<NSString, Parsed> = {
        let cache = NSCache<NSString, Parsed>()
        cache.countLimit = 4096
        return cache
    }()

    @MainActor public static func parse(_ text: String, observe: ((Event) -> Void)? = nil) -> AttributedString {
        guard observe == nil, text.utf8.count <= 4096 else { return parseUncached(text, observe: observe) }
        let key = text as NSString
        if let hit = parsed.object(forKey: key) { return hit.value }
        let value = parseUncached(text, observe: nil)
        parsed.setObject(Parsed(value), forKey: key)
        return value
    }

    private static func parseUncached(_ text: String, observe: ((Event) -> Void)?) -> AttributedString {
        let matches = tokens(text)
        let scalars = text.unicodeScalars
        struct Span {
            var range: Range<String.Index>
            var intent: InlinePresentationIntent
            var link: URL?
        }
        enum Work {
            case span(Span)
            case close
        }
        var pending: [Work] = [.span(Span(range: scalars.startIndex..<scalars.endIndex, intent: [], link: nil))]
        var out = AttributedString()
        func append(_ range: Range<String.Index>, _ span: Span) {
            guard !range.isEmpty else { return }
            let text = String(scalars[range])
            observe?(.text(text))
            var part = AttributedString(text)
            if !span.intent.isEmpty { part.inlinePresentationIntent = span.intent }
            part.link = span.link
            out.append(part)
        }
        while let work = pending.popLast() {
            guard case let .span(span) = work else {
                observe?(.close)
                continue
            }
            var i = span.range.lowerBound
            while i < span.range.upperBound {
                if let token = matches[i], token.end <= span.range.upperBound {
                    append(span.range.lowerBound..<i, span)
                    if token.end < span.range.upperBound {
                        pending.append(.span(Span(range: token.end..<span.range.upperBound, intent: span.intent, link: span.link)))
                    }
                    let target = token.destination.map { String(scalars[$0]) }
                    let destination = target.flatMap(webURL)
                    if let observe, !token.intent.isEmpty || destination != nil {
                        observe(.open(token.intent, target: destination == nil ? nil : target))
                        pending.append(.close)
                    }
                    let inner = Span(range: token.body, intent: span.intent.union(token.intent), link: destination ?? span.link)
                    if token.intent == .code { append(inner.range, inner) } else { pending.append(.span(inner)) }
                    break
                }
                i = scalars.index(after: i)
            }
            if i == span.range.upperBound { append(span.range, span) }
        }
        return out
    }
}

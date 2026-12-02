// Upstream's own function results, replayed through this runtime with the library's functions.
// Fixtures/intelligent-ui-functions.json is openui-rs's conformance/golden/intelligent-ui-functions.json
// (f6ba4c69): its reference/intelligent-ui-functions.ts ran upstream's src/lib/functions (library
// 0.0.2, thesysdev/openui 7b7a519) in Bun through lang-core's parser and evaluator, each call the
// prop of a `Probe` component, in four time zones with the clock fixed and Math.random recorded.
// Each pair holds the program, the probe's value, the evaluation errors and the parse errors.
// Values JSON cannot carry are tagged: {"$num": "-0" | "NaN" | "Infinity" | "-Infinity"},
// {"$utf16": [units]} for a string with a lone surrogate, {"$undefined": true}.
import Foundation
@testable import OpenUI
import OpenUILang
import os
import SwiftUI
import XCTest
@testable import OpenUIIntelligentUI

/// The component every recorded call is the value of.
@OpenUIName("Probe")
@OpenUIComponent
struct ReplayProbe: View {
    var value: OpenUIValue?
    var body: some View { EmptyView() }
}

/// The recorded draws of one call, handed out in order (NaN once they run out).
final class RecordedDraws: Sendable {
    private let state = OSAllocatedUnfairLock(initialState: (remaining: [Double](), extra: false))
    func reset(_ values: [Double]) { state.withLock { $0 = (values, false) } }
    func next() -> Double {
        state.withLock { s in
            guard !s.remaining.isEmpty else { s.extra = true; return .nan }
            return s.remaining.removeFirst()
        }
    }
    var exhaustedExactly: Bool { state.withLock { $0.remaining.isEmpty && !$0.extra } }
}

/// One evaluation of a program with the replay library.
struct ReplayResult {
    let value: OpenUIValue
    let errors: [OpenUIError]
    let parseErrors: [OpenUIError]
}

final class ReplayErrors: Sendable {
    private let list = OSAllocatedUnfairLock<[OpenUIError]>(initialState: [])
    func append(_ error: OpenUIError) { list.withLock { $0.append(error) } }
    var all: [OpenUIError] { list.withLock { $0 } }
}

enum Replay {
    static let library = OpenUILibrary(root: ReplayProbe.self, components: [ReplayProbe.self],
                                       functions: IntelligentUI.functions)

    static func evaluate(_ source: String) -> ReplayResult {
        let parsed = library.storage.parser.parse(LangText(source))
        var store = Store()
        _ = store.initialize(defaults: parsed.stateDeclarations, persisted: .empty)
        let errors = ReplayErrors()
        let root = parsed.evaluateRoot(EvaluationContext(state: store.snapshot, reportError: { errors.append($0) }))
        return ReplayResult(value: root?.props["value"] ?? .null, errors: errors.all, parseErrors: parsed.meta.errors)
    }

    /// The recording's form of a value: the tags for what JSON cannot carry.
    static func tagged(_ value: OpenUIValue) -> OpenUIValue {
        if value.isAbsent { return .record([("$undefined", .bool(true))]) }
        switch value.kind {
        case .number(let n):
            if n == 0 && n.sign == .minus { return .record([("$num", .string("-0"))]) }
            if !n.isFinite { return .record([("$num", .string(n.isNaN ? "NaN" : n < 0 ? "-Infinity" : "Infinity"))]) }
            return value
        case .string(let text):
            if String(decoding: text.utf16, as: UTF16.self).utf16.elementsEqual(text.utf16) { return value }
            return .record([("$utf16", .list(text.utf16.map { .number(Double($0)) }))])
        case .array(let array): return .list(array.items.map(tagged))
        case .object(let object): return .record(object.entries.map { ($0.key, tagged($0.value)) })
        default: return value
        }
    }

    /// An error as the recording writes it (evaluation errors carry `source`, parse errors do not).
    static func recorded(_ error: OpenUIError, parse: Bool) -> OpenUIValue {
        var pairs: [(String, OpenUIValue)] = []
        if !parse { pairs.append(("source", .string(error.source.rawValue))) }
        pairs.append(("code", .string(error.code.rawValue)))
        if let component = error.component { pairs.append(("component", .string(component))) }
        if parse, let path = error.path { pairs.append(("path", .string(path))) }
        if parse {
            pairs.append(("message", .string(error.message)))
            if let statementId = error.statementId { pairs.append(("statementId", .string(statementId))) }
        } else {
            if let statementId = error.statementId { pairs.append(("statementId", .string(statementId))) }
            pairs.append(("message", .string(error.message)))
        }
        if let hint = error.hint { pairs.append(("hint", .string(hint))) }
        return .record(pairs)
    }
}

final class FunctionReplayTests: XCTestCase {
    struct Pair {
        let function: String
        let rule: String?
        let args: OpenUIValue
        let source: String
        let value: OpenUIValue
        let errors: OpenUIValue
        let parseErrors: OpenUIValue
        let zone: String?
        let draws: [Double]?

        init(_ json: OpenUIValue) throws {
            function = try XCTUnwrap(json[key: "function"]?.stringValue)
            rule = json[key: "rule"]?.stringValue
            args = try XCTUnwrap(json[key: "args"])
            source = try XCTUnwrap(json[key: "source"]?.stringValue)
            value = try XCTUnwrap(json[key: "value"])
            errors = try XCTUnwrap(json[key: "errors"])
            parseErrors = json[key: "parseErrors"] ?? .list([])
            zone = json[key: "zone"]?.stringValue
            draws = json[key: "draws"]?.arrayValue?.compactMap(\.numberValue)
        }
    }

    static func recording() throws -> OpenUIValue {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "Fixtures/intelligent-ui-functions", withExtension: "json"))
        return try OpenUIValue(json: String(contentsOf: url, encoding: .utf8))
    }

    override func tearDown() {
        IntelligentUI.environment = .system
        super.tearDown()
    }

    /// Why a recorded pair can differ here. Each is a boundary of the runtime's typed functions,
    /// not of a function body; the test pins how many evaluations each explains.
    enum Gap: String, CaseIterable {
        /// A throw gives null, as upstream's, but the runtime does not report
        /// `@Name threw: <message>` (OpenUIFunctionDefinition's `try?`).
        case throwNotReported = "throw not reported"
        /// A `String` param or result is a Swift String: a lone surrogate becomes U+FFFD, and a
        /// string sliced or split inside a surrogate pair is repaired the same way.
        case loneSurrogate = "lone surrogate"
        /// A `Double` param takes finite numbers only: Infinity or NaN makes a required param's
        /// call null and an optional param missing (upstream computes with them).
        case nonFiniteNumber = "non-finite number"
        /// A `[Double]` param leaves out null and non-finite items, so Allocate never sees the
        /// weight it would reject.
        case numberListItem = "number list item"
        /// A `string | number` param decodes only those cases; upstream passes a boolean, a list
        /// or an object through (`new Date(true)`, `String([1])`).
        case outsideUnion = "value outside the union"
        /// A choice param decodes only its words; upstream passes another value through
        /// (`STYLES[["short"]]` reads "short"). An optional one then reads as missing here, a
        /// required one makes the call null.
        case outsideChoice = "value outside the choice"
        /// The runtime's parser writes an `excess-args` error without lang-core's `path: ""`.
        case excessArgsPath = "excess-args path"
    }

    /// Evaluations (pairs times the zones each runs in) that differ, by reason.
    static let knownGaps: [Gap: Int] = [
        .throwNotReported: 1083, .loneSurrogate: 84, .nonFiniteNumber: 100, .numberListItem: 4,
        .outsideUnion: 252, .outsideChoice: 16, .excessArgsPath: 4,
    ]

    func testEveryRecordedPairReplays() throws {
        let recording = try Self.recording()
        let pairs = try XCTUnwrap(recording[key: "cases"]?.arrayValue).map(Pair.init)
        XCTAssertEqual(pairs.count, 3125)
        let clock = try XCTUnwrap(recording[key: "header"]?[key: "clock"]?.numberValue)
        let zones = try XCTUnwrap(recording[key: "header"]?[key: "zones"]?.arrayValue).compactMap(\.stringValue)
        XCTAssertEqual(zones, ["UTC", "America/New_York", "Asia/Kolkata", "Australia/Lord_Howe"])
        // Every function has recorded pairs.
        XCTAssertEqual(Set(pairs.map(\.function)), Set(IntelligentUI.functions.map { $0.openUIFunction.name }))

        let draws = RecordedDraws()
        var gaps: [Gap: Int] = [:]
        var unexplained: [String] = []
        var matched = 0
        for pair in pairs {
            // A pair without a zone gave the same result in all four.
            for zone in pair.zone.map({ [$0] }) ?? zones {
                IntelligentUI.environment = .init(clock: { Date(timeIntervalSince1970: clock / 1000) },
                                                  timeZone: try XCTUnwrap(TimeZone(identifier: zone)), random: draws.next)
                draws.reset(pair.draws ?? [])
                let result = Replay.evaluate(pair.source)
                let value = Replay.tagged(result.value)
                let errors = OpenUIValue.list(result.errors.map { Replay.recorded($0, parse: false) })
                let parseErrors = OpenUIValue.list(result.parseErrors.map { Replay.recorded($0, parse: true) })
                let valueDiffers = value.jsonString != pair.value.jsonString
                let errorsDiffer = errors.jsonString != pair.errors.jsonString
                let parseErrorsDiffer = parseErrors.jsonString != pair.parseErrors.jsonString
                XCTAssertTrue(draws.exhaustedExactly, "\(pair.source) in \(zone): wrong number of draws")
                guard valueDiffers || errorsDiffer || parseErrorsDiffer else {
                    matched += 1
                    continue
                }
                if let gap = Self.gap(pair, valueDiffers: valueDiffers, errors: errors, parseErrors: parseErrors) {
                    gaps[gap, default: 0] += 1
                } else {
                    unexplained.append("""
                        \(pair.source) in \(zone): value \(value.jsonString) expected \(pair.value.jsonString); \
                        errors \(errors.jsonString) expected \(pair.errors.jsonString); \
                        parse errors \(parseErrors.jsonString) expected \(pair.parseErrors.jsonString)
                        """)
                }
            }
        }
        XCTAssertEqual(unexplained, [])
        XCTAssertEqual(gaps, Self.knownGaps)
        XCTAssertEqual(matched, 8161)
        print("Function replay: \(matched) evaluations equal upstream's; differences: "
              + Gap.allCases.map { "\($0.rawValue) \(gaps[$0] ?? 0)" }.joined(separator: ", "))
    }

    /// The gap that explains a difference, or nil.
    static func gap(_ pair: Pair, valueDiffers: Bool, errors: OpenUIValue, parseErrors: OpenUIValue) -> Gap? {
        let argumentTags = tags(pair.args)
        // Only the throw report is missing: the value and every other error are upstream's.
        let reported = (pair.errors.arrayValue ?? []).filter { !threw($0) }
        if !valueDiffers, parseErrors.jsonString == pair.parseErrors.jsonString,
           errors.jsonString == OpenUIValue.list(reported).jsonString, reported.count < (pair.errors.arrayValue?.count ?? 0) {
            return .throwNotReported
        }
        if argumentTags.contains("$utf16") || tags(pair.value).contains("$utf16") { return .loneSurrogate }
        if argumentTags.contains("$num") { return .nonFiniteNumber }
        let arguments = pair.args.arrayValue ?? []
        if pair.function == "Allocate", arguments.count > 1, arguments[1].arrayValue?.contains(where: \.isNull) == true {
            return .numberListItem
        }
        let dateFunctions = ["FormatDate", "AddDays", "AddMonths", "DaysBetween", "MonthsBetween", "StartOf"]
        let unionArguments = pair.function == "Pad" ? Array(arguments.prefix(1))
            : dateFunctions.contains(pair.function) ? Array(arguments.prefix(pair.function.hasSuffix("Between") ? 2 : 1)) : []
        if unionArguments.contains(where: { $0.stringValue == nil && $0.numberValue == nil }) { return .outsideUnion }
        for (position, words) in choices[pair.function] ?? [:] where arguments.count > position {
            let argument = arguments[position]
            if !argument.isNull, !words.contains(argument.stringValue ?? "") { return .outsideChoice }
        }
        if !valueDiffers, errors.jsonString == pair.errors.jsonString,
           parseErrors.jsonString == pair.parseErrors.jsonString.replacingOccurrences(of: #""path":"","#, with: "") {
            return .excessArgsPath
        }
        return nil
    }

    /// The choice params by position, with their words.
    static let choices: [String: [Int: [String]]] = [
        "Format": [1: ["number", "currency", "percent", "compact"]],
        "Duration": [1: ["short", "clock"]],
        "FormatDate": [1: ["date", "short", "long", "weekday", "month", "time", "datetime", "iso"]],
        "StartOf": [1: ["week", "month", "year"]],
        "GroupBy": [3: ["sum", "avg", "count", "min", "max"]],
        "Pivot": [4: ["sum", "avg", "count", "min", "max"]],
        "Top": [3: ["desc", "asc"]],
        "Bucket": [2: ["day", "week", "month"], 4: ["sum", "avg", "count", "min", "max"]],
    ]

    /// Whether a recorded error is a function's throw report.
    static func threw(_ error: OpenUIValue) -> Bool {
        guard let message = error[key: "message"] else { return false }
        if let text = message.stringValue { return text.contains(" threw: ") }
        // A message holding a lone surrogate is tagged as its code units.
        let units = message[key: "$utf16"]?.arrayValue?.compactMap { $0.numberValue.map { UInt16($0) } } ?? []
        return String(decoding: units, as: UTF16.self).contains(" threw: ")
    }

    /// The tags (`$num` other than -0, `$utf16`, `$undefined`) inside a recorded value.
    static func tags(_ value: OpenUIValue) -> Set<String> {
        var found = Set<String>()
        var work = [value]
        while let next = work.popLast() {
            switch next.kind {
            case .array(let array): work.append(contentsOf: array.items)
            case .object(let object):
                if object.count == 1, let key = object.keys.first, ["$num", "$utf16", "$undefined"].contains(key) {
                    if key != "$num" || object[key]?.stringValue != "-0" { found.insert(key) }
                } else {
                    work.append(contentsOf: object.entries.map(\.value))
                }
            default: break
            }
        }
        return found
    }

    // MARK: The clock, the time zone and the draws

    func testClockAndZoneDetermineNowAndToday() {
        // A millisecond before the epoch, a leap day, and New Year across midnight.
        for name in ["America/New_York", "Australia/Lord_Howe"] {
            for (seconds, now, west, east) in [
                (-0.125, "1969-12-31T23:59:59.875Z", "1969-12-31", "1970-01-01"),
                (951_782_400, "2000-02-29T00:00:00.000Z", "2000-02-28", "2000-02-29"),
                (1_798_761_600, "2027-01-01T00:00:00.000Z", "2026-12-31", "2027-01-01"),
            ] {
                IntelligentUI.environment = .init(clock: { Date(timeIntervalSince1970: seconds) },
                                                  timeZone: TimeZone(identifier: name)!)
                XCTAssertEqual(Replay.evaluate("root = Probe(@Now())").value, .string(now))
                XCTAssertEqual(Replay.evaluate("root = Probe(@Today())").value,
                               .string(name == "America/New_York" ? west : east))
            }
        }
    }

    func testFormatDateStyles() {
        IntelligentUI.environment = .init(timeZone: TimeZone(identifier: "UTC")!)
        for (style, expected) in [("date", "Oct 9, 2026"), ("short", "Oct 9"), ("long", "Friday, October 9, 2026"),
                                  ("weekday", "Fri"), ("month", "Oct 2026"), ("time", "9:30 PM"),
                                  ("datetime", "Oct 9 at 9:30 PM"), ("iso", "2026-10-09")] {
            let result = Replay.evaluate(#"root = Probe(@FormatDate("2026-10-09T21:30Z", "\#(style)"))"#)
            XCTAssertEqual(result.value, .string(expected), style)
            XCTAssertEqual(result.errors, [], style)
        }
    }

    func testDrawsSelectBothEndsAndShuffleInDrawOrder() {
        let draws = RecordedDraws()
        IntelligentUI.environment = .init(random: draws.next)
        for (call, sequence, expected): (String, [Double], OpenUIValue) in [
            ("@Random(1, 3, true)", [0], .number(1)),
            ("@Random(3, 1, true)", [Double(1).nextDown], .number(3)),
            ("@Random(1, 5)", [0.25], .number(2)),
            ("@Pick([])", [], .null),
            ("@Pick([1, 2, 3])", [0], .number(1)),
            ("@Pick([1, 2, 3])", [Double(1).nextDown], .number(3)),
            ("@Shuffle([1, 2, 3])", [0, 0.75], .list([.number(3), .number(2), .number(1)])),
        ] {
            draws.reset(sequence)
            XCTAssertEqual(Replay.tagged(Replay.evaluate("root = Probe(\(call))").value).jsonString, expected.jsonString, call)
            XCTAssertTrue(draws.exhaustedExactly, call)
        }
    }

    func testLocalTimesAtGapsAndOverlapsTakeTheEarlierOffset() throws {
        for (name, text, timestamp) in [
            ("America/New_York", "2026-03-08T02:30", 1_772_955_000_000),
            ("America/New_York", "2026-11-01T01:30", 1_793_511_000_000),
            ("Australia/Lord_Howe", "2026-10-04T02:15", 1_791_042_300_000),
            ("Australia/Lord_Howe", "2026-04-05T01:45", 1_775_313_900_000),
        ] {
            XCTAssertEqual(OIUFn.DateParser.milliseconds(text, in: try XCTUnwrap(TimeZone(identifier: name))), timestamp)
        }
    }

    /// JavaScriptCore's merge sort keeps the left item whenever the comparator gives NaN.
    func testSortWithNaNKeepsJavaScriptCoresOrder() {
        func text(_ values: [Double]) -> [String] { values.map { $0.isNaN ? "NaN" : String($0) } }
        XCTAssertEqual(text(OIUFn.jsSort([3, .nan, 1, 2]) { $0 - $1 }), ["1.0", "2.0", "3.0", "NaN"])
        XCTAssertEqual(text(OIUFn.jsSort([.nan, 3, 1]) { $0 - $1 }), ["NaN", "1.0", "3.0"])
        XCTAssertEqual(OIUFn.jsSort([5, 3, 4, 1, 2]) { $0 - $1 }, [1, 2, 3, 4, 5])
    }
}

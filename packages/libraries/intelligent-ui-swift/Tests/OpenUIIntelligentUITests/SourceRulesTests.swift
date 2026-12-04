// Rules the library's own source keeps, checked by reading it. A new use of a pattern fails here
// with the reason; a justified one is added to the rule's `allowed` list with its file, so every
// exception is written down.
import Foundation
import Testing

struct SourceRule: Sendable, CustomTestStringConvertible {
    let name: String
    /// Matched against each line of code (comment lines are skipped).
    let pattern: String
    /// What to write instead.
    let instead: String
    /// How many lines may match in a file (path under Sources/OpenUIIntelligentUI).
    var allowed: [String: Int] = [:]

    var testDescription: String { name }

    static let all: [SourceRule] = [
        SourceRule(name: "@unchecked Sendable", pattern: #"@unchecked\s+Sendable"#,
                   instead: "Make the type @MainActor, or guard its state with OSAllocatedUnfairLock so the compiler checks it."),
        SourceRule(name: "nonisolated(unsafe)", pattern: #"nonisolated\(unsafe\)"#,
                   instead: "Isolate the value to the main actor or make it Sendable."),
        SourceRule(name: "MainActor.assumeIsolated", pattern: #"assumeIsolated"#,
                   instead: "Mark the function @MainActor: assumeIsolated traps when called off the main thread."),
        SourceRule(name: "NSLock", pattern: #"\bNSLock\b"#,
                   instead: "Use OSAllocatedUnfairLock.withLock, which cannot be left locked."),
        SourceRule(name: "@preconcurrency import", pattern: #"@preconcurrency"#,
                   instead: "Import normally; add an exception only for an SDK type that is not yet marked Sendable.",
                   allowed: ["Text/InlineParagraph.swift": 1]),
        SourceRule(name: "GCD and threads", pattern: #"\b(DispatchQueue|DispatchSemaphore|DispatchGroup|Thread)\."#,
                   instead: "Use async/await and .task, which cancel with the view."),
        SourceRule(name: "try! / as! / fatalError", pattern: #"\btry!|\bas!|\bfatalError\(|\bpreconditionFailure\("#,
                   instead: "The model writes the input: return nil or draw nothing instead of trapping."),
        SourceRule(name: "force unwrap", pattern: #"[A-Za-z0-9_\)\]]!([.\)\], ]|$)"#,
                   instead: "Bind with if let / guard let, or give a default with ??.",
                   allowed: ["Text/InlineParagraph.swift": 1]),
        SourceRule(name: "component name as a string", pattern: #"typeName\s*[!=]=\s*"|"\s*[!=]=\s*\S*typeName\b|switch\s+\S*typeName\b"#,
                   instead: "Compare by type: child.is(OIUTitle.self), or case OIUTitle.self in a switch over the child."),
        SourceRule(name: "AnyView", pattern: #"\bAnyView\b"#,
                   instead: "Use @ViewBuilder or a generic view: AnyView hides the view's identity from SwiftUI."),
        SourceRule(name: "GeometryReader", pattern: #"\bGeometryReader\b"#,
                   instead: "Use a Layout or onGeometryChange; a GeometryReader takes all the space offered and redraws on every size change.",
                   allowed: ["Layout/Carousel.swift": 1, "Text/InlineParagraph.swift": 1, "Play/Celebration/CelebrationHost.swift": 1,
                             "Inputs/Slider.swift": 1, "Media/Chart/PolarChart.swift": 1, "Media/Chart/CartesianChart.swift": 3,
                             "Media/Chart/ChartTooltip.swift": 1]),
        SourceRule(name: "mutable static", pattern: #"\bstatic\s+var\s+\w+\s*(:[^{=]*)?=\s"#,
                   instead: "Use static let, or keep the state in a type the compiler isolates.",
                   allowed: ["Media/Photo/PhotoBudget.swift": 1]),
        SourceRule(name: "print", pattern: #"(^|\s)(print|debugPrint|NSLog)\("#,
                   instead: "Report through the runtime's error reporting, not the console."),
    ]
}

@Suite struct SourceRulesTests {
    /// Every Swift file under Sources/OpenUIIntelligentUI, by its path there.
    static let sources: [(path: String, lines: [Substring])] = {
        let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent().appendingPathComponent("Sources/OpenUIIntelligentUI")
        let files = FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil)?.compactMap { $0 as? URL } ?? []
        return files.filter { $0.pathExtension == "swift" }.sorted { $0.path < $1.path }.compactMap { url in
            guard let text = try? String(contentsOf: url, encoding: .utf8) else { return nil }
            return (String(url.path.dropFirst(root.path.count + 1)), text.split(separator: "\n", omittingEmptySubsequences: false))
        }
    }()

    @Test func theSourceIsFound() {
        #expect(Self.sources.count > 100, "found \(Self.sources.count) files: the test looks in the wrong folder")
    }

    @Test(arguments: SourceRule.all)
    func theSourceKeeps(_ rule: SourceRule) throws {
        let regex = try Regex(rule.pattern)
        var seen: [String: Int] = [:]
        for (path, lines) in Self.sources {
            let hits = lines.enumerated().filter { _, line in
                !line.drop(while: \.isWhitespace).hasPrefix("//") && line.contains(regex)
            }
            seen[path] = hits.count
            let allowed = rule.allowed[path] ?? 0
            #expect(hits.count <= allowed, """
                \(rule.name): \(path) has \(hits.count) (allowed \(allowed)) at line \(hits.map { String($0.offset + 1) }.joined(separator: ", ")). \
                \(rule.instead)
                """)
        }
        // An exception that is no longer used comes off the list, so the list only shrinks.
        for (path, allowed) in rule.allowed {
            #expect(seen[path] == allowed, "\(rule.name): \(path) is allowed \(allowed) but has \(seen[path] ?? 0); update the list")
        }
    }
}

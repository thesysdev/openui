// The evaluation budgets (native; security review #3 and #11): programs whose work or strings multiply
// past the node cap stop quickly with one `size-limit` error and keep what was built.
import Foundation
import OpenUILang
import Testing

private let library = try! Library(json: LangText(libraryJSON))

private struct Run { let tree: ElementNode?; let errors: [OpenUIError]; let ms: Double }

private final class Errors: @unchecked Sendable {
    private let lock = NSLock()
    private var list: [OpenUIError] = []
    func append(_ e: OpenUIError) { lock.lock(); list.append(e); lock.unlock() }
    var all: [OpenUIError] { lock.lock(); defer { lock.unlock() }; return list }
}

private func run(_ program: String, results: [String: PropValue] = [:]) -> Run {
    let result = library.parse(LangText(program))
    let errors = Errors()
    let t0 = Date()
    let tree = result.evaluateRoot(EvaluationContext(queryResults: results, reportError: { errors.append($0) }))
    return Run(tree: tree, errors: errors.all, ms: Date().timeIntervalSince(t0) * 1000)
}

private func sizeLimits(_ errors: [OpenUIError]) -> [OpenUIError] { errors.filter { $0.code == .sizeLimit } }

/// The 200 ms bound holds in release builds (debug builds are several times slower).
private func fast(_ ms: Double) -> Bool {
    #if DEBUG
    return ms < 5_000
    #else
    return ms < 200
    #endif
}

private func nestedEach(_ levels: Int, _ inner: String, list: (Int) -> String = { _ in "l" }) -> String {
    (1...levels).reduce(inner) { inner, i in "@Each(\(list(i)), \"v\(i)\", \(inner))" }
}

@Test func nestedEachStopsAtTheWorkBudget() throws {
    // 10^6 template evaluations (security review #3).
    let r = run("root = Stack([\(nestedEach(6, "Input(\"x\")"))])\nl = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\n")
    #expect(fast(r.ms), "took \(r.ms) ms")
    let limits = sizeLimits(r.errors)
    #expect(limits.count == 1, "\(r.errors)")
    #expect(limits.first?.message.contains("supported work (1000000 steps)") == true)
    #expect(r.tree != nil)
}

@Test func nestedEachOverASharedDagStopsAtTheWorkBudget() throws {
    // a6 has 10^6 leaves through shared arrays; walking every path with @Each is 10^6 evaluations.
    let dag = (1...6).map { i in "a\(i) = [" + Array(repeating: "a\(i - 1)", count: 10).joined(separator: ", ") + "]\n" }.joined()
    let each = nestedEach(6, "Input(\"x\")") { i in i == 6 ? "a6" : "v\(i + 1)" }
    let r = run("root = Stack([\(each)])\na0 = 1\n\(dag)")
    #expect(fast(r.ms), "took \(r.ms) ms")
    #expect(sizeLimits(r.errors).count == 1, "\(r.errors)")
    #expect(r.tree != nil)
}

@Test func elementwiseOverASharedDagStopsAtTheWorkBudget() throws {
    let dag = (1...7).map { i in "a\(i) = [" + Array(repeating: "a\(i - 1)", count: 10).joined(separator: ", ") + "]\n" }.joined()
    let r = run("root = Stack([Input(\"x\", \"\" + @Abs(a7))])\na0 = 1\n\(dag)")
    #expect(fast(r.ms), "took \(r.ms) ms")
    #expect(sizeLimits(r.errors).count == 1, "\(r.errors)")
}

@Test func manyPropsSharingOneHeavyStatementReportOnce() throws {
    let props = Array(repeating: "Stack([heavy])", count: 200).joined(separator: ", ")
    let r = run("root = Stack([\(props)])\nheavy = Stack([\(nestedEach(5, "Input(\"x\")"))])\nl = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]\n")
    #expect(fast(r.ms), "took \(r.ms) ms")
    #expect(sizeLimits(r.errors).count == 1, "\(r.errors)")
}

@Test func stringDoublingStopsAtTheStringBudget() throws {
    // ~2M-unit strings built for 50 props would hold ~200 MB (security review #11).
    let chain = (1...21).map { "s\($0) = s\($0 - 1) + s\($0 - 1)\n" }.joined()
    let inputs = (1...50).map { "Input(s21 + \"\($0)\")" }.joined(separator: ", ")
    let r = run("root = Stack([\(inputs)])\ns0 = \"x\"\n\(chain)")
    #expect(fast(r.ms), "took \(r.ms) ms")
    let limits = sizeLimits(r.errors)
    #expect(limits.count == 1, "\(r.errors)")
    #expect(limits.first?.message.contains("4194304 UTF-16 units") == true)
    #expect(r.tree != nil)
}

@Test func actionTextCountsOnTheStringBudget() throws {
    let chain = (1...20).map { "s\($0) = s\($0 - 1) + s\($0 - 1)\n" }.joined()
    let steps = (1...10).map { _ in "@ToAssistant(s20), @OpenUrl(s20)" }.joined(separator: ", ")
    let r = run("root = Stack([a])\na = Action([\(steps)])\ns0 = \"x\"\n\(chain)")
    #expect(fast(r.ms), "took \(r.ms) ms")
    #expect(sizeLimits(r.errors).count == 1, "\(r.errors)")
}

@Test func largeRealDataStaysWithinTheBudgets() throws {
    let rows: [PropValue] = (1...2000).map { i in
        .record([("name", .string("Item \(i)")), ("region", .string(i % 2 == 0 ? "EU" : "US")), ("amount", .number(Double(i) * 1.5))])
    }
    let r = run("root = Stack(@Each(@Sort(q.rows, \"amount\", \"desc\"), \"r\", Stack([Input(r.name + \" \" + r.region, r.region + \": \" + r.amount)])))\n"
                + "q = Query(\"t\", {}, {rows: []})\n", results: ["q": .record([("rows", .list(rows))])])
    #expect(r.errors.isEmpty, "\(r.errors.map { $0.message })")
    guard case .array(let children)? = r.tree?.props["children"]?.kind else { Issue.record("no children"); return }
    #expect(children.count == 2000)
}

@Test func stateDefaultsShareOneBudgetPerParse() throws {
    let each = nestedEach(6, "1") { _ in "[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]" }
    let states = (1...50).map { "$s\($0) = \(each)" }.joined(separator: "\n")
    let t0 = Date()
    let result = library.parse(LangText("root = Stack([])\n\(states)\n"))
    let ms = Date().timeIntervalSince(t0) * 1000
    #expect(fast(ms), "took \(ms) ms")
    #expect(result.stateDeclarations.count == 50)
    let limits = sizeLimits(result.meta.errors)
    #expect(limits.count == 1, "\(result.meta.errors)")
    #expect(limits.first?.message.contains("supported work") == true)
}

@Test func callsAfterARootEvaluationShareOneBudget() throws {
    let mutations = (1...100).map { "m\($0) = Mutation(\"save\", {a: heavy})" }.joined(separator: "\n")
    let result = library.parse(LangText("root = Stack([])\nl = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\nheavy = \(nestedEach(6, "1"))\n\(mutations)\n"))
    _ = result.evaluateRoot(EvaluationContext())
    let errors = Errors()
    let t0 = Date()
    for m in result.mutationStatements { _ = result.toMutationNode(m, EvaluationContext(reportError: { errors.append($0) })) }
    let ms = Date().timeIntervalSince(t0) * 1000
    #expect(fast(ms), "took \(ms) ms")
    #expect(sizeLimits(errors.all).count == 1, "\(errors.all)")
}

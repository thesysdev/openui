// A plain list of actions in an `ActionExpression` prop is data the component receives as it is, with
// no error (spec 1.0, section 6.3; case actions/011-action-list-is-data, which lang-core passes).
import Foundation
import OpenUILang
import Testing

/// spec/fixtures/1.0/library.json: `Button.action` is `ActionExpression`, `@CopyToClipboard` an action.
private let library: Library = {
    let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        .appendingPathComponent("../../../../spec/fixtures/1.0/library.json").standardized
    return try! Library(json: LangText(String(contentsOf: url, encoding: .utf8)))
}()

/// The parse errors and the evaluated `action` prop of the `save` Button.
private func saveAction(_ action: String) throws -> ([String], PropValue?) {
    let result = library.parse(LangText("""
    $saved = false
    root = Stack([save])
    save = Button("Save", \(action))
    """))
    let errors = result.meta.errors.map { "\($0.code.rawValue) \($0.statementId ?? "")" }
    let root = try #require(result.evaluateRoot(EvaluationContext()))
    guard case .array(let children)? = root.props["children"]?.kind,
          case .element(let button)? = children.items.first?.kind else {
        Issue.record("no Button in the Stack")
        return (errors, nil)
    }
    return (errors, button.props["action"])
}

/// The steps of each plan in a list, by kind.
private func stepKinds(_ value: PropValue?) -> [[String]] {
    guard case .array(let items)? = value?.kind else { return [] }
    return items.items.map { item in
        guard case .action(let plan) = item.kind else { return ["not a plan: \(item.json().string)"] }
        return plan.steps.map { step in
            switch step {
            case .set: return "Set"
            case .continueConversation: return "ToAssistant"
            case .custom(let name, _): return name
            default: return "\(step)"
            }
        }
    }
}

@Test func aListOfActionsIsData() throws {
    let (errors, action) = try saveAction(#"[@Set($saved, true), @ToAssistant("Saved")]"#)
    #expect(errors == [])
    #expect(stepKinds(action) == [["Set"], ["ToAssistant"]])
}

@Test func aListWithALibraryActionIsData() throws {
    let (errors, action) = try saveAction(#"[@CopyToClipboard("x"), Action([@ToAssistant("Saved")])]"#)
    #expect(errors == [])
    #expect(stepKinds(action) == [["CopyToClipboard"], ["ToAssistant"]])
}

@Test func aListWithOtherValuesIsStillAMismatch() throws {
    let (errors, action) = try saveAction(#"[@Set($saved, true), "Saved"]"#)
    #expect(errors == ["type-mismatch save"])
    #expect(action == nil)
}

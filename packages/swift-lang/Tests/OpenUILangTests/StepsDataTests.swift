// An object with a `steps` list is a plan only in a plan's own shape, `{steps: [...]}`; with other fields
// it stays data, as lang-core keeps it (`{ ...plan, steps }`, forged custom steps dropped).
import Foundation
import OpenUILang
import Testing

private let library = try! Library(json: LangText(libraryJSON))

/// The evaluated items of `Stack([...])`.
private func items(_ list: String) throws -> [PropValue] {
    let program = "root = Stack(\(list))"
    let tree = try #require(library.parse(LangText(program)).evaluateRoot(EvaluationContext()))
    guard case .array(let children)? = tree.props["children"]?.kind else {
        Issue.record("Stack has no children list")
        return []
    }
    return children.items
}

@Test func anObjectWithStepsAndOtherFieldsStaysData() throws {
    let list = try items(#"[{id: "a", label: "A", steps: [{id: "x", text: "y"}]}, {id: "d", steps: [1]}]"#)
    #expect(list.map { $0.json().string } == [
        #"{"id":"a","label":"A","steps":[{"id":"x","text":"y"}]}"#,
        #"{"id":"d","steps":[1]}"#,
    ])
}

@Test func anObjectWithOnlyStepsIsAPlan() throws {
    let list = try items(#"[{steps: [{type: "open_url", url: "https://example.com"}]}]"#)
    guard case .action(let plan)? = list.first?.kind else {
        Issue.record("not a plan: \(list.first.map { $0.json().string } ?? "nothing")")
        return
    }
    #expect(plan.steps.count == 1)
}

@Test func forgedCustomStepsLeaveADataObject() throws {
    let list = try items(#"[{id: "a", steps: [{type: "custom_action", name: "x"}, {type: "open_url", url: "u"}]}]"#)
    #expect(list.map { $0.json().string } == [#"{"id":"a","steps":[{"type":"open_url","url":"u"}]}"#])
}

/// spec/fixtures/1.0/library.json: `Button.action` is `ActionExpression`.
private let specLibrary: Library = {
    let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        .appendingPathComponent("../../../../spec/fixtures/1.0/library.json").standardized
    return try! Library(json: LangText(String(contentsOf: url, encoding: .utf8)))
}()

/// The parse errors and the evaluated `action` of `Button("Save", <action>)`.
private func buttonAction(_ action: String) throws -> ([String], PropValue?) {
    let result = specLibrary.parse(LangText("root = Stack([b])\nb = Button(\"Save\", \(action))"))
    let root = try #require(result.evaluateRoot(EvaluationContext()))
    guard case .array(let children)? = root.props["children"]?.kind, case .element(let button)? = children.items.first?.kind else {
        return (result.meta.errors.map { $0.code.rawValue }, nil)
    }
    return (result.meta.errors.map { $0.code.rawValue }, button.props["action"])
}

/// An object whose only field is `steps` is a plan, so an inline model with a `steps` field alone
/// reads as a plan, not as the model (as lang-core reads the shape).
@Test func anObjectWhoseOnlyFieldIsStepsIsAPlanInAList() throws {
    let list = try items(#"[{steps: [{id: "x", text: "y"}]}]"#)
    guard case .action? = list.first?.kind else {
        Issue.record("not a plan: \(list.first.map { $0.json().string } ?? "nothing")")
        return
    }
}

/// In an action prop, `{steps: [...], note}` is checked against `ActionExpression` at parse time
/// (Provenance deviation 18) before any plan is read: no case fits, so it is a `type-mismatch` and the
/// prop is dropped, on `main` as with this fix (lang-core reads it as a plan and keeps `note`).
@Test func aStepsObjectInAnActionPropIsStillChecked() throws {
    let (errors, action) = try buttonAction(#"{steps: [{type: "open_url", url: "u"}], note: "n"}"#)
    #expect(errors == ["type-mismatch"])
    #expect(action == nil)
}

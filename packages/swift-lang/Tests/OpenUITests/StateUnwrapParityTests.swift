import Testing
@testable import OpenUI

@Suite @MainActor struct StateUnwrapParityTests {
    @Test func persistedInputsOverrideNullAndOnlyTopLevelFieldsUnwrap() {
        let store = StateStore()
        let field = OpenUIValue.object(["value": .number(2)])
        store.initialize(defaults: LangObject([("$family", .null), ("$now", .null)]),
                         persisted: LangObject([("$family", .string("small")), ("$now", .number(42)),
                                                ("$field", field), ("$list", .list([field]))]))
        #expect(store.evaluationState["$family"] == .string("small"))
        #expect(store.evaluationState["$now"] == .number(42))
        #expect(store.evaluationState["$field"] == .number(2))
        #expect(store.evaluationState["$list"] == .list([field]))
        #expect(store.snapshot["$field"] == field)
    }
}

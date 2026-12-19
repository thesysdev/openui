// With MemberImportVisibility (on in new Xcode 26 app targets) a member is visible only when its
// defining module is imported. This file imports OpenUIApp alone and uses the members of the types
// OpenUI hands out that OpenUILang defines: OpenUIError's fields, OpenUIValue's constructors and
// kind, and OpenUIState's json.
import OpenUIApp
import SwiftUI
import Testing

/// The README's error handler.
struct IsoErrorLog: View {
    var body: some View {
        OpenUIView("root = IsoCard(\"Hi\")", isStreaming: false)
            .onOpenUIError { errors in
                for error in errors { print(error.code, error.message, error.hint ?? "", error.severity as Any) }
            }
    }
}

@Suite struct ImportVisibilityTests {
    @Test func openUIErrorFieldsAreVisible() throws {
        #expect(throws: OpenUIError.self) { try OpenUIState(json: "[1]") }
        do { _ = try OpenUIState(json: "[1]") } catch let error as OpenUIError {
            #expect(error.code == .parseFailed)
            #expect(error.source == .runtime)
            #expect(!error.message.isEmpty)
            #expect(error.statementId == nil && error.component == nil && error.path == nil && error.toolName == nil)
        }
    }

    @Test func openUIValueMembersAreVisible() throws {
        let value: OpenUIValue = .object(["n": .number(2), "s": .string("a"), "b": .bool(true), "z": .null])
        #expect(value[key: "n"]?.numberValue == 2)
        if case .object(let object) = value.kind { #expect(object.keys == ["n", "s", "b", "z"]) } else { Issue.record("not an object") }
        #expect(value.description == value.jsonString)
        #expect(OpenUIValue.list([.number(1)]).arrayValue?.count == 1)
    }

    @Test func emptyStateSerializes() throws {
        let state = OpenUIState([:])
        #expect(state.json == "{}")
        #expect(try OpenUIState(json: state.json) == state)
    }
}

// Macro edge cases from the human QA of PR #1798 (issue 37): each one is a clear error instead of
// a failure inside generated code or a prop that is silently left out.
import SwiftSyntaxMacros
import SwiftSyntaxMacrosTestSupport
import XCTest
@testable import OpenUIMacros

final class QAMacroTests: XCTestCase {
    func diagnostics(_ source: String, _ expected: [DiagnosticSpec], file: StaticString = #filePath, line: UInt = #line) {
        assertMacroExpansion(source, expandedSource: strippingMacroAttributes(source), diagnostics: expected, macros: devxMacros,
                             file: file, line: line)
    }

    /// A Hashable component failed to compile inside the generated code.
    func testHashableComponentIsAnError() {
        diagnostics("""
            @OpenUIComponent
            struct Rating: View, Hashable {
                var value: Double
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "an @OpenUIComponent view cannot be Hashable (it holds its element); compare its props instead",
                                 line: 2, column: 22)])
    }

    /// A prop inside `#if` was silently left out.
    func testPropInsideIfConfigIsAnError() {
        diagnostics("""
            @OpenUIComponent
            struct Rating: View {
                var value: Double
                #if DEBUG
                var note: String = "n"
                #endif
                var body: some View { Text("x") }
            }
            """, [DiagnosticSpec(message: "a prop inside #if is not read; declare it outside the #if", line: 5, column: 5)])
    }
}

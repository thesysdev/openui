// The backend's committed spec is the app library's, with its prompt options. This bundle is a plain macOS unit-test bundle
// with no host app: the app's sandbox would keep a hosted test from writing the repo's file. It
// compiles the library's own files from OrdersChat/ (AppLibrary.swift, Orders.swift, OrderRow.swift:
// the target membership exceptions in the project) and links OpenUI and OpenUIIntelligentUI.
import Foundation
import OpenUI
import XCTest

nonisolated final class SpecDriftTests: XCTestCase {
    /// `backend/openui-spec.json`, found from this file's path in the example.
    private static let specFile = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent() // app/OrdersChatSpecTests
        .deletingLastPathComponent() // app
        .deletingLastPathComponent() // the example
        .appendingPathComponent("backend/openui-spec.json")

    /// Passes while the file matches the library and its prompt options; writes it when it is
    /// missing. When either changed, fails with the update command: run
    /// `TEST_RUNNER_OPENUI_UPDATE_SPEC=1 xcodebuild test -project OrdersChat.xcodeproj -scheme OrdersChat -destination 'platform=macOS' -skipMacroValidation -only-testing:OrdersChatSpecTests`
    /// and commit the file.
    @MainActor func testTheCommittedSpecMatchesTheLibrary() throws {
        try OpenUI.checkSpec(AppLibrary.library, promptOptions: AppLibrary.promptOptions, at: Self.specFile)
    }
}

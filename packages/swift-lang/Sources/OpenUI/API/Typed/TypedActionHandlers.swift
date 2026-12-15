import SwiftUI
import OpenUI

// MARK: Typed handlers

extension View {
    /// Handles one library action: a press of `@CopyToClipboard(...)` calls `handler` with the
    /// action's params and does not reach `onOpenUIAction(_:)`. Params that do not fit the type
    /// leave the event to the general handler.
    public func onOpenUIAction<A: OpenUIActionType>(_ type: A.Type, _ handler: @escaping @MainActor (A) -> Void) -> some View {
        transformEnvironment(\.openUISetupTypedActions) { handlers in
            handlers.named[A.openUIAction.name] = { params in
                guard let action = A.openUIMake(params) else { return false }
                handler(action)
                return true
            }
        }
    }
}

/// The typed action handlers set with `onOpenUIAction(_:_:)`, by action name.
struct OpenUISetupTypedActions: @unchecked Sendable {
    var named: [String: @MainActor (OpenUIValue) -> Bool] = [:]
}

extension EnvironmentValues {
    @Entry var openUISetupTypedActions = OpenUISetupTypedActions()
}

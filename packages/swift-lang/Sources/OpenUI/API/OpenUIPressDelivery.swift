import SwiftUI

/// A live view runs its presses locally. A snapshot host supplies a button for each request.
public struct OpenUIPressDelivery: Sendable {
    enum Kind: Sendable {
        case closure
        case view(@MainActor @Sendable (OpenUIPressRequest, AnyView) -> AnyView)
    }
    let kind: Kind
    public static let closure = OpenUIPressDelivery(kind: .closure)

    public static func view(_ make: @escaping @MainActor @Sendable (OpenUIPressRequest, AnyView) -> AnyView) -> Self {
        Self(kind: .view(make))
    }
}

extension EnvironmentValues {
    @Entry public var openUIPressDelivery: OpenUIPressDelivery = .closure
}

extension View {
    public func openUIPressDelivery(_ delivery: OpenUIPressDelivery) -> some View {
        environment(\.openUIPressDelivery, delivery)
    }
}

public struct OpenUIPressButton<Label: View>: View {
    @Environment(\.openUIPressDelivery) private var delivery
    private let press: OpenUIPress?
    private let label: Label

    public init(_ press: OpenUIPress?, @ViewBuilder label: () -> Label) {
        self.press = press
        self.label = label()
    }

    public var body: some View {
        switch delivery.kind {
        case .closure:
            Button { press?() } label: { label }
        case .view(let make):
            if let request = press?.request?() {
                make(request, AnyView(label))
            } else {
                // Keep the button style for an inert control.
                Button(action: {}) { label }
            }
        }
    }
}

extension OpenUITrigger {
    @MainActor
    public func press(_ label: String, _ action: OpenUIActionPlan?, validateForm: Bool = true,
                      itemContext: OpenUIValue? = nil) -> OpenUIPress {
        OpenUIPress(label: label, request: {
            guard let owner, let address = owner.session.address(of: owner.node) else { return nil }
            let path = action.flatMap { owner.node.element.path(ofAction: $0.action) }
            return OpenUIPressRequest(address: address, kind: .action(
                label: label, plan: path, validateForm: validateForm,
                itemContext: itemContext?.jsonString, formName: form?.currentName))
        }) {
            self(label, action, validateForm: validateForm, itemContext: itemContext)
        }
    }
}

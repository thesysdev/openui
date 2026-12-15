import Foundation

/// A portable description of a press. The host resolves the address and action on its current tree.
public struct PressRequest: Sendable, Hashable, Codable {
    public enum Kind: Sendable, Hashable, Codable {
        case action(label: String, plan: [ValuePathStep]?, validateForm: Bool, itemContext: String?, formName: String?)
        /// Both values are JSON strings. "shown" captures the field in the pressed frame.
        case write(prop: String, key: String, formName: String?, value: String, shown: String?)
    }

    public let address: ElementAddress
    public let kind: Kind

    public init(address: ElementAddress, kind: Kind) {
        self.address = address
        self.kind = kind
    }

    public var encoded: String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        // Only strings, integers and booleans are encoded, at a fixed nesting depth.
        return String(decoding: try! encoder.encode(self), as: UTF8.self)
    }

    public init(encoded: String) throws {
        self = try JSONDecoder().decode(Self.self, from: Data(encoded.utf8))
    }
}

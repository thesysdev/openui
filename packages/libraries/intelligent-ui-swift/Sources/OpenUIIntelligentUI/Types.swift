// The prop types the components share, as upstream's lib/schemas.ts and lib/controls.ts declare
// them. A named type prints under its name in the prompt and sits once in the spec's `$defs`
// (lang-core `tagSchemaId`): `Node`, `Color`, `Length`, `Radius`, `Rules`. The Swift names carry
// the OIU prefix so they never shadow SwiftUI's (`Color`).
import OpenUI

/// Any component, or a list of them (from @Each). Printed as `Node`.
@OpenUIName("Node")
@OpenUIModel
enum OIUNode {
    case entry(OpenUIEntry)
}

/// A text or components (upstream's `slot`, `z.union([z.string(), children])`). Printed as
/// `string | Node[]`.
///
/// Written by hand rather than with `@OpenUIModel` so it reads what upstream's `renderSlot`
/// draws besides the two printed cases: a lone component (`Popover(Icon("info", "sm"), ...)`, as
/// Popover's own description suggests) is a one-item list, and a number is its text.
enum OIUSlot {
    case text(String)
    case nodes([OIUNode])
}

extension OIUSlot: OpenUIBindable {
    nonisolated static var openUIPropType: OpenUIPropType {
        .union(flattening: [String.openUIPropType, [OIUNode].openUIPropType])
    }

    @MainActor static func openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> Self? {
        if let text = String.openUIDecode(value, in: scope) { return .text(text) }
        if let nodes = [OIUNode].openUIDecode(value, in: scope) { return .nodes(nodes) }
        if case .element = value.kind, let node = OIUNode.openUIDecode(value, in: scope) { return .nodes([node]) }
        if let number = value.numberValue, number.isFinite { return .text(OpenUIValue.number(number).displayString) }
        return nil
    }

    nonisolated init?(openUIValue value: OpenUIValue) {
        if let text = String(openUIValue: value) {
            self = .text(text)
        } else if let nodes = [OIUNode](openUIValue: value) {
            self = .nodes(nodes)
        } else if let number = value.numberValue, number.isFinite {
            self = .text(OpenUIValue.number(number).displayString)
        } else {
            return nil
        }
    }

    nonisolated var openUIValue: OpenUIValue {
        switch self {
        case .text(let text): text.openUIValue
        case .nodes(let nodes): nodes.openUIValue
        }
    }

    nonisolated static var openUIEmpty: Self { .text("") }
}

/// A token or a CSS color. Printed as `Color`.
@OpenUIName("Color")
@OpenUIModel
enum OIUColor {
    case value(String)
}

/// A px number or a CSS length such as "50%". Printed as `Length`.
@OpenUIName("Length")
@OpenUIModel
enum OIULength {
    case px(Double)
    case css(String)
}

/// The radius words of `Radius`.
enum OIURadiusWord: String, OpenUIChoice {
    case sm, md, lg, xl, full
}

/// A radius word or px. Printed as `Radius`.
@OpenUIName("Radius")
@OpenUIModel
enum OIURadius {
    case word(OIURadiusWord)
    case px(Double)
}

/// A field's validation inside a Form. Printed as `Rules`.
@OpenUIName("Rules")
@OpenUIModel(.inline)
struct OIURules {
    var required: Bool?
    var email: Bool?
    var url: Bool?
    var numeric: Bool?
    var min: Double?
    var max: Double?
    var minLength: Double?
    var maxLength: Double?
    var pattern: String?
}

/// Cross-axis alignment of a layout.
enum OIUAlign: String, OpenUIChoice {
    case start, center, end, stretch
}

/// Main-axis distribution of a layout.
enum OIUJustify: String, OpenUIChoice {
    case start, center, end, between
}

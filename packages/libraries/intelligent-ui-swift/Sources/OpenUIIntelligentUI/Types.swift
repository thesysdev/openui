// The prop types the components share, as upstream's lib/schemas.ts and lib/controls.ts declare
// them. A named type prints under its name in the prompt and sits once in the spec's `$defs`
// (lang-core `tagSchemaId`): `Node`, `Color`, `Length`, `Radius`, `Rules`. The Swift names carry
// the OIU prefix so they never shadow SwiftUI's (`Color`).
import OpenUI

/// Any component, or a list of them (from @Each). Printed as `Node`.
@OpenUIName("Node")
@OpenUIModel
@_spi(OpenUIIntelligentUIParts) public enum OIUNode {
    case entry(OpenUIEntry)
}

/// A text or components (upstream's `slot`, `z.union([z.string(), children])`). Printed as
/// `string | Node[]`.
///
/// The runtime's union reads the two printed cases, and a number or boolean as its text. A lone
/// component (`Popover(Icon("info", "sm"), ...)`), which upstream's `renderSlot` draws, is a
/// type mismatch here: the model writes a one-item list (README, Differences from the TypeScript library).
@OpenUIModel
@_spi(OpenUIIntelligentUIParts) public enum OIUSlot {
    case text(String)
    case nodes([OIUNode])
}

/// A token or a CSS color. Printed as `Color`.
@OpenUIName("Color")
@OpenUIModel
@_spi(OpenUIIntelligentUIParts) public enum OIUColor {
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
@_spi(OpenUIIntelligentUIParts) public struct OIURules {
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
@_spi(OpenUIIntelligentUIParts) public enum OIUAlign: String, OpenUIChoice, Sendable {
    case start, center, end, stretch
}

/// Main-axis distribution of a layout.
enum OIUJustify: String, OpenUIChoice {
    case start, center, end, between
}

// What the inputs share, as upstream's lib/controls.ts and lib/schemas.ts give it: a field's state
// key (`useFieldName`), its rules for the runtime (`useFieldRules`), and the option lists of
// Select, SegmentedControl and RadioGroup (`optionList`, `choiceList`, `toOption`).
import OpenUI
import SwiftUI

// MARK: Field names

/// upstream's `useFieldName(label, statementId)`: the statement name, else a non-empty label, else
/// a generated id (react's `useId`). A statement name is unique in a program; a label is not, so
/// two inline fields labelled "Name" in one Form share a key.
@_spi(OpenUIIntelligentUIParts) public enum OIUFieldName {
    /// A fresh key for a field with neither a statement name nor a label. `@State` evaluates its
    /// initial value on every init of the view and keeps the first, so this has no side effect.
    public static func generated() -> String { ":oiu\(UUID().uuidString):" }

    public static func resolve(statementId: String?, label: String?, generated: String) -> String {
        if let statementId, !statementId.isEmpty { return statementId }
        if let label, !label.isEmpty { return label }
        return generated
    }
}

extension OIURules {
    /// The rules as the runtime's form validation reads them.
    public var openUIRules: OpenUIRules {
        OpenUIRules(required: required, email: email, url: url, numeric: numeric, min: min, max: max,
                    minLength: minLength, maxLength: maxLength, pattern: pattern)
    }

    /// Whether any rule is active (lang-core `parseStructuredRules(rules).length > 0`: false and
    /// null skip a rule).
    var isActive: Bool {
        required == true || email == true || url == true || numeric == true || min != nil || max != nil
            || minLength != nil || maxLength != nil || pattern != nil
    }
}

@_spi(OpenUIIntelligentUIParts) extension Optional where Wrapped == OIURules {
    /// upstream's `useFieldRules(...).required`: inside a Form (`@Environment(\.openUIFormName)` is
    /// set, as upstream checks for a form validation context), with a required rule.
    public func marksRequired(inForm: Bool) -> Bool {
        guard inForm, let rules = self, rules.isActive else { return false }
        return rules.required == true
    }
}

// MARK: Input's value

/// Input's two-way value, `string | number`. An emptied number field holds null (`number(nil)`),
/// so a program can tell "empty" from zero; the prompt keeps upstream's `string | number`.
@OpenUIModel
@_spi(OpenUIIntelligentUIParts) public enum OIUInputValue: Equatable {
    case text(String)
    case number(Double?)

    /// The value an emptied number field stores: null.
    public static var empty: OIUInputValue { .number(nil) }

    /// `String(field.value ?? "")`.
    public var text: String {
        switch self {
        case .text(let text): text
        case .number(let n?): OIUFn.numberText(n)
        case .number(nil): ""
        }
    }
}

// MARK: Options

/// One option as the controls use it: a string value and label, and a description for RadioGroup.
@_spi(OpenUIIntelligentUIParts) public struct OIUOptionItem: Equatable, Sendable {
    public var value: String
    public var label: String
    var description: String?

    init(value: String, label: String, description: String? = nil) {
        self.value = value; self.label = label; self.description = description
    }
}

/// The object form of Select's and SegmentedControl's option.
@OpenUIModel(.inline)
@_spi(OpenUIIntelligentUIParts) public struct OIUOptionObject: Equatable, Sendable {
    var value: String
    var label: String
}

/// Select's and SegmentedControl's option: `string | {value: string, label: string}`. A number or
/// boolean reads as its text (the runtime's union); an object needs both strings.
@OpenUIModel
@_spi(OpenUIIntelligentUIParts) public enum OIUOption: Equatable, Sendable {
    case text(String)
    case object(OIUOptionObject)

    public var item: OIUOptionItem {
        switch self {
        case .text(let text): OIUOptionItem(value: text, label: text)
        case .object(let object): OIUOptionItem(value: object.value, label: object.label)
        }
    }
}

/// The object form of RadioGroup's option.
@OpenUIModel(.inline)
struct OIUChoiceOptionObject: Equatable, Sendable {
    var value: String
    var label: String
    var description: String?
}

/// RadioGroup's option: `string | {value: string, label: string, description?: string}`.
@OpenUIModel
enum OIUChoiceOption: Equatable, Sendable {
    case text(String)
    case object(OIUChoiceOptionObject)

    var item: OIUOptionItem {
        switch self {
        case .text(let text): OIUOptionItem(value: text, label: text)
        case .object(let object): OIUOptionItem(value: object.value, label: object.label, description: object.description)
        }
    }
}

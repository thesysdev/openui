// What the inputs share, as upstream's lib/controls.ts and lib/schemas.ts give it: a field's state
// key (`useFieldName`), its rules for the runtime (`useFieldRules`), and the option lists of
// Select, SegmentedControl and RadioGroup (`optionList`, `choiceList`, `toOption`).
import OpenUI
import SwiftUI

// MARK: Field names

/// upstream's `useFieldName(label, statementId)`: the statement name, else a non-empty label, else
/// a generated id (react's `useId`). A statement name is unique in a program; a label is not, so
/// two inline fields labelled "Name" in one Form share a key.
@MainActor
enum OIUFieldName {
    private static var next = 0

    /// A fresh key for a field with neither a statement name nor a label.
    static func generated() -> String {
        next += 1
        return ":oiu\(next):"
    }

    static func resolve(statementId: String?, label: String?, generated: String) -> String {
        if let statementId, !statementId.isEmpty { return statementId }
        if let label, !label.isEmpty { return label }
        return generated
    }
}

extension EnvironmentValues {
    /// Inside the library's Form: a field with rules marks its label as required, as upstream's
    /// `useFieldRules` does only when a form validation context is there.
    @Entry var insideIntelligentForm = false
}

extension OIURules {
    /// The rules as the runtime's form validation reads them.
    var openUIRules: OpenUIRules {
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

extension Optional where Wrapped == OIURules {
    /// upstream's `useFieldRules(...).required`: inside a Form, with a required rule.
    func marksRequired(inForm: Bool) -> Bool {
        guard inForm, let rules = self, rules.isActive else { return false }
        return rules.required == true
    }
}

// MARK: Input's value

/// Input's two-way value, `string | number`. An emptied number field holds null (`empty`), so a
/// program can tell "empty" from zero; the prompt keeps upstream's `string | number`.
enum OIUInputValue: OpenUIBindable, Equatable {
    case text(String)
    case number(Double)
    case empty

    static var openUIPropType: OpenUIPropType { .union([.string, .number]) }
    static var openUIEmpty: OIUInputValue { .text("") }

    init?(openUIValue value: OpenUIValue) {
        switch value.kind {
        case .string: self = .text(value.stringValue ?? "")
        case .number(let n): self = .number(n)
        case .null: self = .empty
        default: return nil
        }
    }

    var openUIValue: OpenUIValue {
        switch self {
        case .text(let text): .string(text)
        case .number(let n): .number(n)
        case .empty: .null
        }
    }

    /// `String(field.value ?? "")`.
    var text: String {
        switch self {
        case .text(let text): text
        case .number(let n): OIUFn.numberText(n)
        case .empty: ""
        }
    }
}

// MARK: Options

/// One option as the controls use it: a string value and label, and a description for RadioGroup.
struct OIUOptionItem: Equatable, Sendable {
    var value: String
    var label: String
    var description: String?

    /// upstream's `toOption`: a model writes options loosely (a number, an object with only a label,
    /// a null value); each comes out with a string value and label, and one with neither is dropped.
    init?(_ value: OpenUIValue) {
        switch value.kind {
        case .null:
            return nil
        case .object:
            let label = value[key: "label"].flatMap { $0.isNull ? nil : $0 }
            let given = value[key: "value"].flatMap { $0.isNull ? nil : $0 }
            guard let text = label ?? given else { return nil }
            self.value = (given ?? label ?? text).displayString
            self.label = text.displayString
            description = value[key: "description"]?.stringValue
        case .array, .element, .action, .binding:
            return nil
        default:
            self.value = value.displayString
            label = value.displayString
        }
    }

    init(value: String, label: String, description: String? = nil) {
        self.value = value; self.label = label; self.description = description
    }
}

/// Select's and SegmentedControl's option: `string | {value: string, label: string}`.
struct OIUOption: OpenUIPropValue, Equatable, Sendable {
    let item: OIUOptionItem

    static var openUIPropType: OpenUIPropType {
        .union([.string, .object([.string("value", required: true), .string("label", required: true)])])
    }

    init?(openUIValue value: OpenUIValue) {
        guard let item = OIUOptionItem(value) else { return nil }
        self.item = item
    }

    var openUIValue: OpenUIValue { .record([("value", .string(item.value)), ("label", .string(item.label))]) }
}

/// RadioGroup's option: `string | {value: string, label: string, description?: string}`.
struct OIUChoiceOption: OpenUIPropValue, Equatable, Sendable {
    let item: OIUOptionItem

    static var openUIPropType: OpenUIPropType {
        .union([.string, .object([.string("value", required: true), .string("label", required: true),
                                  .string("description")])])
    }

    init?(openUIValue value: OpenUIValue) {
        guard let item = OIUOptionItem(value) else { return nil }
        self.item = item
    }

    var openUIValue: OpenUIValue {
        var pairs: [(String, OpenUIValue)] = [("value", .string(item.value)), ("label", .string(item.label))]
        if let description = item.description { pairs.append(("description", .string(description))) }
        return .record(pairs)
    }
}

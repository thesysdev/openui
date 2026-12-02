// DatePicker: upstream's lib/DatePicker over react-components' DatePicker in the kit's Field. The
// trigger is a button in the field look showing the date ("MMM d, yyyy", or "Select a date" in the
// secondary ink) with a chevron; it opens a graphical calendar in a small panel anchored to it (a
// popover, never a sheet). The value is "YYYY-MM-DD" in local time, as upstream converts it. A pick
// outside min..max is refused with upstream's message ("Choose Jan 5, 2026 or later"); the calendar
// also greys those days out.
import OpenUI
import SwiftUI

/// Dates, min and max are "YYYY-MM-DD". rules takes only required.
@OpenUIName("DatePicker")
@OpenUIComponent
struct OIUDatePicker: View {
    @OpenUIBinding var value: String
    var label: String?
    var min: String?
    var max: String?
    var rules: OIURules?
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.openUIFormName) private var formName
    @Environment(\.intelligentTheme) private var theme
    @State private var generatedName = OIUFieldName.generated()
    @State private var open = false
    @State private var hovered = false
    @State private var rangeError: String? = nil

    var body: some View {
        let name = OIUFieldName.resolve(statementId: statementId, label: label, generated: generatedName)
        OpenUIFormField(name, value: $value, rules: rules?.openUIRules) { field in
            let date = CivilDay.date(field.value)
            OIUField(label: label, required: rules.marksRequired(inForm: formName != nil), error: rangeError ?? field.error) {
                Button {
                    open.toggle()
                } label: {
                    HStack(spacing: 8) {
                        Text(verbatim: date.map(CivilDay.display) ?? "Select a date")
                            .foregroundStyle((date == nil ? theme.ink.mixedWithTransparent(0.6)
                                : field.enabled ? theme.ink : theme.ink.mixedWithTransparent(0.2)).color)
                            .lineLimit(1)
                            .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                        LucideDrawing(name: "chevron-down", tint: theme.ink.mixedWithTransparent(0.6).color)?
                            .frame(width: 16, height: 16)
                    }
                    .oiuFieldBox(OIUFieldState(open: open, hovered: hovered && field.enabled,
                                               invalid: (rangeError ?? field.error) != nil, enabled: field.enabled),
                                 theme: theme)
                }
                .buttonStyle(.plain)
                .disabled(!field.enabled)
                .onHover { hovered = $0 }
                .accessibilityLabel(Text(verbatim: label ?? "Date"))
                .accessibilityValue(Text(verbatim: date.map(CivilDay.display) ?? ""))
                .popover(isPresented: $open, attachmentAnchor: .rect(.bounds), arrowEdge: .bottom) {
                    OIUCalendar(selection: date, min: min.flatMap(CivilDay.date), max: max.flatMap(CivilDay.date)) { picked in
                        let text = CivilDay.text(picked)
                        let problem = CivilDay.outOfRange(text, min: min, max: max)
                        rangeError = problem
                        guard problem == nil, field.enabled else { return }
                        field.value = text
                        open = false
                    }
                }
                .onChange(of: field.enabled) { _, enabled in if !enabled { open = false } }
            }
        }
    }
}

/// The graphical calendar in the open panel, limited to min..max.
private struct OIUCalendar: View {
    let selection: Date?
    let min: Date?
    let max: Date?
    let pick: @MainActor (Date) -> Void
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let theme = IntelligentTheme.forScheme(colorScheme)
        let shown = Binding<Date>(get: { selection ?? CivilDay.clamp(Date(), min: min, max: max) }, set: pick)
        Group {
            switch (min, max) {
            case let (low?, high?) where low <= high:
                DatePicker("", selection: shown, in: low...high, displayedComponents: .date)
            case let (low?, nil):
                DatePicker("", selection: shown, in: low..., displayedComponents: .date)
            case let (nil, high?):
                DatePicker("", selection: shown, in: ...high, displayedComponents: .date)
            default:
                DatePicker("", selection: shown, displayedComponents: .date)
            }
        }
        .datePickerStyle(.graphical)
        .labelsHidden()
        .tint(theme.ink.color)
        .padding(12)
        .presentationCompactAdaptation(.popover)
        .presentationBackground(theme.canvas.color)
    }
}

/// upstream's "YYYY-MM-DD" <-> Date in local time (react-components' calendar picks local
/// midnight; converting through UTC would shift the day).
enum CivilDay {
    /// `/^\d{4}-\d{2}-\d{2}$/`.
    static func isDate(_ text: String) -> Bool {
        let units = Array(text.utf8)
        guard units.count == 10, units[4] == 45, units[7] == 45 else { return false }
        return units.enumerated().allSatisfy { index, unit in index == 4 || index == 7 || (48...57).contains(unit) }
    }

    /// The local midnight of a "YYYY-MM-DD" text; nil when it is not one or names no day (2026-02-30).
    static func date(_ text: String) -> Date? {
        guard isDate(text) else { return nil }
        let parts = text.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        let components = DateComponents(year: parts[0], month: parts[1], day: parts[2])
        guard let date = calendar.date(from: components),
              calendar.component(.month, from: date) == parts[1] else { return nil }
        return date
    }

    static func text(_ date: Date) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        func pad(_ n: Int, _ width: Int) -> String {
            let digits = String(n)
            return String(repeating: "0", count: Swift.max(0, width - digits.count)) + digits
        }
        return "\(pad(c.year ?? 0, 4))-\(pad(c.month ?? 1, 2))-\(pad(c.day ?? 1, 2))"
    }

    /// date-fns `format(date, "MMM d, yyyy")`, as react-components' trigger and upstream's
    /// `toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"})` write it.
    static func display(_ date: Date) -> String {
        displayLock.lock()
        defer { displayLock.unlock() }
        displayFormatter.timeZone = .current
        return displayFormatter.string(from: date)
    }

    /// One formatter (making one per draw costs more than formatting); the lock serialises it.
    nonisolated(unsafe) private static let displayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.dateFormat = "MMM d, yyyy"
        return formatter
    }()
    private static let displayLock = NSLock()

    /// upstream's `outOfRange`: why a picked date falls outside min..max ("YYYY-MM-DD" strings
    /// compare in date order), or nil.
    static func outOfRange(_ text: String, min: String?, max: String?) -> String? {
        guard !text.isEmpty else { return nil }
        if let min, isDate(min), text < min { return "Choose \(spoken(min)) or later" }
        if let max, isDate(max), text > max { return "Choose \(spoken(max)) or earlier" }
        return nil
    }

    private static func spoken(_ text: String) -> String { date(text).map(display) ?? text }

    static func clamp(_ date: Date, min: Date?, max: Date?) -> Date {
        if let min, date < min { return min }
        if let max, date > max { return max }
        return date
    }
}

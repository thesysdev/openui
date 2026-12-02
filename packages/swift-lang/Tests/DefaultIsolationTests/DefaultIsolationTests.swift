// The macros in a module built as Xcode 26 builds a new app target: default isolation MainActor
// and inferred isolated conformances (Package.swift sets both for this target). Every prop kind,
// an object type, a union, a two-way prop, a form field, an action, a function and a tool must
// compile here, and the library built from them must export its spec.
import OpenUI
import SwiftUI
import Testing

/// A String choice. Declared `nonisolated`: with main-actor default isolation an enum's
/// conformances would otherwise be isolated to the main actor, and a prop type is read off it.
nonisolated enum IsoTone: String, OpenUIChoice { case calm, loud }

/// An Int choice.
nonisolated enum IsoLevel: Int, OpenUIChoice { case one = 1, two }

/// A choice without `nonisolated` (OpenUIChoice refines SendableMetatype), read with a default.
enum IsoMood: String, OpenUIChoice { case a, b }
@OpenUIComponent
struct IsoMoodCard: View {
    var mood: IsoMood = .a
    var body: some View { Text("x") }
}

/// An object type.
@OpenUIModel(.inline)
struct IsoStop {
    var city: String
    var days: Int = 1
}

/// A card.
@OpenUIComponent
struct IsoCard: View {
    var title: String
    var body: some View { Text(title) }
}

/// A note.
@OpenUIComponent
struct IsoNote: View {
    var text: String
    var body: some View { Text(text) }
}

/// Reads its children's types and props through the public `OpenUIChild` API (an OIU Popover).
@OpenUIComponent
struct IsoPopover: View {
    var children: OpenUIChildren
    var body: some View {
        let names = children.compactMap { entry -> String? in
            guard case .child(let child) = entry else { return nil }
            return child.component(IsoCard.self)?.title ?? child.typeName
        }
        Text(names.joined(separator: ","))
    }
}

/// A union of components, drawn with `switch`.
@OpenUIModel
enum IsoItem: View {
    case card(IsoCard)
    case note(IsoNote)

    var body: some View {
        switch self {
        case .card(let card): card
        case .note(let note): note
        }
    }
}

/// A union of values.
@OpenUIModel
enum IsoAmount {
    case value(Double)
    case label(String)
}

/// Copy a text.
@OpenUIAction
struct IsoCopy {
    var text: String
}

/// Find stops.
@OpenUITool(returns: [IsoStop].self)
struct IsoFindStops {
    var city: String
    var limit: Int = 5
}

/// Log the user out.
@OpenUITool
struct IsoLogOut {}

/// Half of a number.
@OpenUIFunction
struct IsoHalf {
    var value: Double
    nonisolated func callAsFunction() -> Double { value / 2 }
}

/// Every prop kind.
@OpenUIComponent
struct IsoEverything: View {
    var name: String
    var flag: Bool = false
    var count: Int = 0
    var ratio: Double?
    var scale: Float?
    var width: CGFloat?
    var tone: IsoTone = .calm
    var level: IsoLevel?
    var raw: OpenUIValue?
    var tags: [String] = []
    var labels: [String: String]?
    var cards: [IsoCard] = []
    var stop: IsoStop?
    var items: [IsoItem] = []
    var amount: IsoAmount?
    var content: OpenUIChildren?
    var header: OpenUIChild?
    var onOpen: OpenUIActionPlan?
    var `default`: String?
    var rules: OpenUIRules?
    @OpenUIBinding var selected: Bool
    @OpenUIBinding var value: String?
    @OpenUIBinding var size: Int? = 2
    @State private var pressed = false
    @Environment(\.openUITrigger) private var trigger
    @Environment(\.openUIIsStreaming) private var isStreaming

    var body: some View {
        VStack {
            Text(name)
            OpenUIFormField(name, value: $value, rules: rules) { field in
                TextField(name, text: Binding(get: { field.value ?? "" }, set: { field.value = $0 }))
                    .disabled(!field.enabled)
            }
            Toggle(name, isOn: $selected.binding)
            Stepper("\(size ?? 0)", value: Binding(get: { size ?? 0 }, set: { size = $0 }))
            ForEach(items.indices, id: \.self) { items[$0] }
            if let onOpen { Button("Open") { onOpen() } }
            Button("Send") { trigger("Send", onOpen) }.disabled(isStreaming)
        }
    }
}

/// A titled panel around any components.
@OpenUIComponent
struct IsoPanel: View {
    var title: String
    var content: OpenUIChildren
    var body: some View { VStack { Text(title); content } }
}

@Suite struct DefaultIsolationTests {
    @Test func libraryExportsEveryKind() throws {
        let library = OpenUILibrary(root: IsoEverything.self, components: [IsoEverything.self, IsoCard.self, IsoNote.self, IsoPanel.self],
                                    functions: [IsoHalf.self], actions: [IsoCopy.self], tools: [IsoFindStops.self, IsoLogOut.self])
        let spec = try OpenUIValue(json: library.specJSON)
        let signature = spec[key: "components"]?[key: "IsoEverything"]?[key: "signature"]?.stringValue ?? ""
        #expect(signature.hasPrefix("IsoEverything(name: string, flag?: boolean"))
        #expect(signature.contains(#"tone?: "calm" | "loud""#))
        #expect(signature.contains("default?: string"))
        #expect(signature.contains("selected: $binding<boolean>, value?: $binding<string>, size?: $binding<number>"))
        #expect(library.componentNames.contains("IsoPanel"))
        #expect(spec[key: "tools"]?.arrayValue?.map { $0[key: "name"]?.stringValue } == ["iso_find_stops", "iso_log_out"])
    }

    @Test func modelValuesUseThePropProtocol() {
        #expect(IsoStop(city: "Pune").openUIValue[key: "city"]?.stringValue == "Pune")
    }
}

/// Model types nested in a namespace see their siblings.
enum IsoTrip {
    /// A price.
    @OpenUIModel(.inline) struct Price { var amount: Double }
    /// A price or a note.
    @OpenUIModel enum Item { case price(Price); case note(String) }
    /// A list of items.
    @OpenUIComponent struct Card: View {
        var items: [Item]
        var total: Price?
        var body: some View { Text("\(items.count)") }
    }
}

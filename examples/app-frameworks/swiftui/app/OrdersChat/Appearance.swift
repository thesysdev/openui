import OpenUIIntelligentUI
import SwiftUI

/// The window's root: the chat in the light or dark mode the reader picked with the toolbar switch,
/// else in the system's. The mode is set here, above everything, so the app's chrome and the
/// answers Intelligent UI draws switch together.
struct ChatWindow: View {
    var model: ChatModel
    /// The reader's pick: nil until they press the switch, and while nil the window follows the system.
    @Binding var picked: IntelligentUIMode?
    var openURL: ((URL) -> Void)?

    init(model: ChatModel, picked: Binding<IntelligentUIMode?>, openURL: ((URL) -> Void)? = nil) {
        self.model = model
        _picked = picked
        self.openURL = openURL
    }

    /// The system's setting: read here, outside the modes applied below, so it is never the
    /// forced one.
    @Environment(\.colorScheme) private var systemScheme

    var body: some View {
        ChatView(model: model, openURL: openURL)
            .environment(\.appearanceMode, Binding(
                get: { picked ?? (systemScheme == .dark ? .dark : .light) },
                set: { picked = $0 }
            ))
            // Intelligent UI's views and the app's chrome read the mode from here, and the
            // window (its title bar, toolbar and system controls) follows it too.
            .intelligentUIMode(picked)
            .preferredColorScheme(picked.map { $0 == .dark ? .dark : .light })
    }
}

extension IntelligentUIMode {
    /// The mode as scene storage keeps it: "light", "dark", or "" for none picked.
    static func stored(_ value: String) -> IntelligentUIMode? {
        switch value {
        case "light": .light
        case "dark": .dark
        default: nil
        }
    }

    var stored: String { self == .dark ? "dark" : "light" }
}

extension EnvironmentValues {
    /// The window's light or dark mode, which the toolbar switch flips. Nil outside a `ChatWindow`.
    @Entry var appearanceMode: Binding<IntelligentUIMode>? = nil
}

/// The toolbar's light/dark switch: a sun in dark mode, a moon in light mode.
struct AppearanceSwitch: View {
    @Binding var mode: IntelligentUIMode

    var body: some View {
        let dark = mode == .dark
        Button {
            mode = dark ? .light : .dark
        } label: {
            Image(systemName: dark ? "sun.max" : "moon")
        }
        .accessibilityLabel(dark ? "Switch to light mode" : "Switch to dark mode")
        .help(dark ? "Switch to light mode" : "Switch to dark mode")
    }
}

// react-ui's light theme (openui-defaults.scss, tag.scss, callout.scss, Charts/utils/paletteUtils.ts)
// as one value, plus a dark variant. Every colour the library draws comes from here.
import SwiftUI

/// Colours (light and dark), type sizes, spacing and corner radii. Set it with `.openUITheme(_:)`;
/// views read the colours for the current appearance from `@Environment(\.openUIColors)`.
public struct OpenUITheme: Sendable, Equatable {
    public var light: Colors
    public var dark: Colors
    public var typography: Typography
    public var spacing: Spacing
    public var radii: Radii

    public init(light: Colors = .light, dark: Colors = .dark, typography: Typography = Typography(),
                spacing: Spacing = Spacing(), radii: Radii = Radii()) {
        self.light = light; self.dark = dark; self.typography = typography; self.spacing = spacing; self.radii = radii
    }

    /// react-ui's look.
    public static let `default` = OpenUITheme()

    /// The colours for one appearance.
    public struct Colors: Sendable, Equatable {
        /// Primary buttons, links, the info callout bar; a custom component's highlight.
        public var accent: Color
        /// Text on `accent`.
        public var onAccent: Color
        public var textPrimary: Color
        public var textSecondary: Color
        /// Disabled text.
        public var textTertiary: Color
        /// The page behind the content.
        public var surface: Color
        /// Recessed panels (Card "sunk", tags, list indicators).
        public var sunk: Color
        /// A faint fill (inputs, zebra rows).
        public var highlight: Color
        /// Rules and quiet borders.
        public var border: Color
        /// Borders of interactive controls.
        public var borderInteractive: Color
        /// A focused control's border.
        public var borderEmphasis: Color
        public var danger: Color
        public var dangerText: Color
        public var dangerSubtle: Color
        public var success: Color
        public var successText: Color
        public var successSubtle: Color
        public var warning: Color
        public var warningText: Color
        public var warningSubtle: Color
        public var info: Color
        public var infoText: Color
        public var infoSubtle: Color
        /// Muted control text (a table's page counter).
        public var muted: Color
        /// A segmented bar's empty track.
        public var track: Color
        /// The chart colour ramp, dark to light (react-ui `OCEAN_DEFAULT`).
        public var chartPalette: [Color]
        /// The accent is the SwiftUI tint (`OpenUIView(text, isStreaming:)` without `.openUITheme`).
        public internal(set) var accentIsTint = false

        /// The accent to fill or draw with: the platform `.tint` on the environment path
        /// (`OpenUIView(text, isStreaming:)` with no `.openUITheme`), else `accent`.
        public var accentStyle: AnyShapeStyle { accentIsTint ? AnyShapeStyle(.tint) : AnyShapeStyle(accent) }

        public init(accent: Color, onAccent: Color, textPrimary: Color, textSecondary: Color, textTertiary: Color,
                    surface: Color, sunk: Color, highlight: Color, border: Color, borderInteractive: Color,
                    borderEmphasis: Color, danger: Color, dangerText: Color, dangerSubtle: Color, success: Color,
                    successText: Color, successSubtle: Color, warning: Color, warningText: Color, warningSubtle: Color,
                    info: Color, infoText: Color, infoSubtle: Color, muted: Color, track: Color, chartPalette: [Color]) {
            self.accent = accent; self.onAccent = onAccent; self.textPrimary = textPrimary; self.textSecondary = textSecondary
            self.textTertiary = textTertiary; self.surface = surface; self.sunk = sunk; self.highlight = highlight
            self.border = border; self.borderInteractive = borderInteractive; self.borderEmphasis = borderEmphasis
            self.danger = danger; self.dangerText = dangerText; self.dangerSubtle = dangerSubtle; self.success = success
            self.successText = successText; self.successSubtle = successSubtle; self.warning = warning
            self.warningText = warningText; self.warningSubtle = warningSubtle; self.info = info; self.infoText = infoText
            self.infoSubtle = infoSubtle; self.muted = muted; self.track = track; self.chartPalette = chartPalette
        }

        public static let light = Colors(
            accent: Color(red: 0.15, green: 0.39, blue: 0.92), onAccent: .white,
            textPrimary: Color(white: 0.04), textSecondary: Color(white: 0.04).opacity(0.6),
            textTertiary: Color(white: 0.04).opacity(0.2), surface: .white,
            sunk: Color.black.opacity(0.04), highlight: Color.black.opacity(0.02), border: Color.black.opacity(0.06),
            borderInteractive: Color.black.opacity(0.12), borderEmphasis: Color.black.opacity(0.3),
            danger: Color(red: 0.86, green: 0.15, blue: 0.15), dangerText: Color(red: 0.73, green: 0.11, blue: 0.11),
            dangerSubtle: Color(red: 0.86, green: 0.15, blue: 0.15).opacity(0.08),
            success: Color(red: 0.09, green: 0.64, blue: 0.29), successText: Color(red: 0.08, green: 0.40, blue: 0.20),
            successSubtle: Color(red: 0.09, green: 0.64, blue: 0.29).opacity(0.12),
            warning: Color(red: 0.85, green: 0.47, blue: 0.02), warningText: Color(red: 0.57, green: 0.29, blue: 0.0),
            warningSubtle: Color(red: 0.92, green: 0.70, blue: 0.03).opacity(0.16),
            info: Color(red: 0.17, green: 0.50, blue: 1.0), infoText: Color(red: 0.12, green: 0.25, blue: 0.69),
            infoSubtle: Color(red: 0.17, green: 0.50, blue: 1.0).opacity(0.12),
            muted: Color(red: 0.42, green: 0.45, blue: 0.50), track: Color(white: 0.955),
            chartPalette: ocean)

        public static let dark = Colors(
            accent: Color(red: 0.38, green: 0.58, blue: 0.98), onAccent: .white,
            textPrimary: Color(white: 0.96), textSecondary: Color(white: 0.96).opacity(0.6),
            textTertiary: Color(white: 0.96).opacity(0.25), surface: Color(white: 0.07),
            sunk: Color.white.opacity(0.06), highlight: Color.white.opacity(0.03), border: Color.white.opacity(0.1),
            borderInteractive: Color.white.opacity(0.18), borderEmphasis: Color.white.opacity(0.4),
            danger: Color(red: 0.94, green: 0.33, blue: 0.33), dangerText: Color(red: 0.99, green: 0.55, blue: 0.55),
            dangerSubtle: Color(red: 0.94, green: 0.33, blue: 0.33).opacity(0.14),
            success: Color(red: 0.2, green: 0.78, blue: 0.4), successText: Color(red: 0.5, green: 0.88, blue: 0.6),
            successSubtle: Color(red: 0.2, green: 0.78, blue: 0.4).opacity(0.16),
            warning: Color(red: 0.98, green: 0.62, blue: 0.1), warningText: Color(red: 0.99, green: 0.78, blue: 0.4),
            warningSubtle: Color(red: 0.98, green: 0.75, blue: 0.1).opacity(0.18),
            info: Color(red: 0.38, green: 0.62, blue: 1.0), infoText: Color(red: 0.6, green: 0.75, blue: 1.0),
            infoSubtle: Color(red: 0.38, green: 0.62, blue: 1.0).opacity(0.16),
            muted: Color(red: 0.62, green: 0.65, blue: 0.70), track: Color(white: 0.16),
            chartPalette: ocean.reversed())

        private static let ocean: [Color] = [
            0x0D47A1, 0x1565C0, 0x1976D2, 0x1E88E5, 0x2196F3, 0x42A5F5,
            0x64B5F6, 0x90CAF9, 0xBBDEFB, 0xE3F2FD, 0xEFF8FF,
        ].map { (rgb: Int) in Color(red: Double(rgb >> 16 & 0xFF) / 255, green: Double(rgb >> 8 & 0xFF) / 255, blue: Double(rgb & 0xFF) / 255) }
    }

    /// Text sizes in points (react-ui `--openui-text-body-*`); scaled with Dynamic Type.
    public struct Typography: Sendable, Equatable {
        public var small: CGFloat = 14
        public var body: CGFloat = 16
        public var large: CGFloat = 18
        public init() {}
    }

    /// `--openui-space-*` in points.
    public struct Spacing: Sendable, Equatable {
        public var xs: CGFloat = 6, s: CGFloat = 8, m: CGFloat = 12, l: CGFloat = 18, xl: CGFloat = 24, xxl: CGFloat = 36
        public init() {}

        /// A gap name from the language ("none", "xs" ... "2xl"); unknown or absent names are `m`.
        public func gap(_ name: String?) -> CGFloat {
            switch name {
            case "none": return 0
            case "xs": return xs
            case "s": return s
            case "l": return l
            case "xl": return xl
            case "2xl": return xxl
            default: return m
            }
        }
    }

    /// Corner radii in points.
    public struct Radii: Sendable, Equatable {
        public var control: CGFloat = 8
        public var panel: CGFloat = 16
        public var table: CGFloat = 14
        public init() {}
    }
}

extension EnvironmentValues {
    /// The theme in effect (`.openUITheme(_:)`).
    @Entry public var openUITheme: OpenUITheme = .default

    /// The theme's colours for the current appearance.
    public var openUIColors: OpenUITheme.Colors {
        colorScheme == .dark ? openUITheme.dark : openUITheme.light
    }
}

extension View {
    /// Sets the theme for the OpenUI views inside.
    /// `OpenUIView(text, isStreaming:)` then uses the theme's accent instead of the `.tint`.
    public func openUITheme(_ theme: OpenUITheme) -> some View {
        environment(\.openUITheme, theme).environment(\.openUIThemeIsSet, true)
    }
}

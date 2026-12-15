extension IntelligentTheme {
    /// Resolve a foreground Color prop using the library's token and CSS rules.
    package func color(_ value: OIUColor) -> ThemeColor? {
        guard let foreground = ColorValue.foreground(value),
              case let .color(color)? = paint(foreground) else { return nil }
        return color
    }
}

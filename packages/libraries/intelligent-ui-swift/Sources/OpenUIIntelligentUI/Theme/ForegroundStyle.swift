// The text and glyph colour the library's views draw with.
import SwiftUI

extension EnvironmentValues {
    /// The foreground a parent set with `intelligentForegroundStyle`, for views
    /// that draw glyphs themselves (a Canvas cannot read SwiftUI's foreground).
    @Entry var intelligentForeground: ThemeColor? = nil
}

extension View {
    /// Sets the foreground and keeps `intelligentForeground` in step with it.
    /// nil keeps the inherited foreground.
    @_spi(OpenUIIntelligentUIParts) public func intelligentForegroundStyle(_ color: ThemeColor?) -> some View {
        foregroundStyle(color.map { AnyShapeStyle($0.color) } ?? AnyShapeStyle(.foreground))
            .transformEnvironment(\.intelligentForeground) { foreground in
                if let color { foreground = color }
            }
    }
}

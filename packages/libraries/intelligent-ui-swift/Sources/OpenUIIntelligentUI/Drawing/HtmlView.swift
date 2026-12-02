// HtmlView: upstream's lib/HtmlView over components/HtmlView. The model's page
// runs in a sandboxed WebKit view (HtmlViewBrowser.swift): an opaque-origin
// frame under upstream's content policy, in an ephemeral data store, with no
// navigation or new windows. The box fits the page's reported height, or the
// height prop, clamped to 80...2400 (360 until the page reports). While the
// message streams it shows a placeholder, so the page does not reload on
// every chunk.
//
// If a script loops forever, the app and other HtmlView pages stay
// responsive, and Stop or dismissing the view releases it. Its WebContent
// process may keep running at background priority until the app quits:
// WebKit exposes no public API to end it sooner.
import OpenUI
import SwiftUI

/// Sandboxed HTML page with inline JS, for games and canvas. No network except script CDNs. Fits its content unless height is set.
@OpenUIName("HtmlView")
@OpenUIComponent
struct OIUHtmlView: View {
    var html: String
    var height: Double?
    var title: String?
    @Environment(\.openUIIsStreaming) private var isStreaming
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.colorScheme) private var scheme
    @State private var measuredHeight: CGFloat? = nil

    static let minimumHeight: CGFloat = 80
    static let maximumHeight: CGFloat = 2400
    /// The height before the page reports one.
    static let startingHeight: CGFloat = 360

    static func clamp(_ height: Double) -> CGFloat { min(maximumHeight, max(minimumHeight, CGFloat(height))) }

    /// `typeof height === "number" && height > 0`, clamped.
    private var fixedHeight: CGFloat? {
        guard let height, height > 0 else { return nil }
        return Self.clamp(height)
    }

    var body: some View {
        let fixed = fixedHeight
        let boxHeight = fixed ?? measuredHeight ?? Self.startingHeight
        let outline = RoundedRectangle(cornerRadius: theme.radiusLg, style: .circular)
        Group {
            if isStreaming {
                HtmlViewStatus(text: "Preparing the interactive view…", color: theme.muted.color)
            } else {
                let document = HtmlViewDocument(html: html, dark: scheme == .dark)
                HtmlViewPage(document: document, title: title.flatMap { $0.isEmpty ? nil : $0 } ?? "Interactive view",
                             autoSizing: fixed == nil) {
                    measuredHeight = Self.clamp($0)
                }
                .id(document)
            }
        }
        .frame(minWidth: 0, maxWidth: .infinity)
        .frame(height: boxHeight - 2)
        .clipContainer(to: RoundedRectangle(cornerRadius: theme.radiusLg - 1, style: .circular))
        .padding(1)
        .background(theme.canvas.color, in: outline)
        .overlay(outline.strokeBorder(theme.border.color).allowsHitTesting(false))
    }
}

/// A line of status text in the box.
private struct HtmlViewStatus: View {
    let text: String
    var color: Color = .primary

    var body: some View {
        Text(verbatim: text)
            .font(.system(size: 13))
            .foregroundStyle(color)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// The running page, with its Stop control, or the stopped state.
private struct HtmlViewPage: View {
    let document: HtmlViewDocument
    let title: String
    let autoSizing: Bool
    let onHeight: (Double) -> Void
    @State private var stopped = false
    @State private var hovering = false
    @FocusState private var stopFocused: Bool

    var body: some View {
        if stopped {
            VStack(spacing: 4) {
                HtmlViewStatus(text: "Interactive view stopped").fixedSize()
                Button("Reload") { stopped = false }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            HtmlViewBrowser(document: document, title: title, autoSizing: autoSizing, onHeight: onHeight) {
                stopped = true
            }
            // WebKit does not report a stalled script through its public
            // delegate. This control works without a reply from the page.
            .overlay(alignment: .topTrailing) {
                Button { stopped = true } label: {
                    Image(systemName: "stop.circle")
                }
                .buttonStyle(.bordered)
                .accessibilityLabel("Stop interactive view")
                .help("Stop interactive view")
                .focused($stopFocused)
                .opacity(hovering || stopFocused ? 1 : 0)
                .allowsHitTesting(hovering || stopFocused)
                .padding(4)
            }
            .onHover { hovering = $0 }
            .accessibilityAction(named: "Stop interactive view") { stopped = true }
        }
    }
}

// YouTube: upstream's lib/YouTube over components/YouTube. A video by id or
// URL, full width at 16:9 on black with the theme's large radius, played from
// youtube-nocookie.com. Upstream's iframe is `loading="lazy"`: the player
// loads once its box first comes into view, and, as Image, only once the
// message has settled, so a half-streamed id never loads. An input upstream's
// pattern doesn't match draws nothing.
import OpenUI
import SwiftUI

/// Embedded YouTube video by id or URL. Only a video you know exists.
@OpenUIName("YouTube")
@OpenUIComponent
struct OIUYouTube: View {
    var video: String
    var title: String?
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.openUIIsStreaming) private var isStreaming
    @Environment(\.youTubeEmbedOrigin) private var origin
    @Environment(\.openURL) private var openURL
    @State private var reachedViewport = false

    /// Upstream's `title || "YouTube video"`.
    static func title(_ value: String?) -> String {
        guard let value, !value.isEmpty else { return "YouTube video" }
        return value
    }

    var body: some View {
        if let embed = YouTubeEmbed(video: video) {
            let bounds = YouTubeBounds(radius: theme.radiusLg)
            bounds.fill(Color.black)
                .overlay {
                    if !isStreaming, reachedViewport, let address = embed.address(on: origin) {
                        YouTubePlayerBrowser(address: address, title: Self.title(title)) { openURL($0) }
                            .id(address)
                    }
                }
                .onGeometryChange(for: Bool.self, of: Self.inViewport) { visible in
                    if visible { reachedViewport = true }
                }
                .clipContainer(to: bounds)
        }
    }

    /// The box has a size and intersects the scroll viewports around it.
    nonisolated private static func inViewport(_ proxy: GeometryProxy) -> Bool {
        guard proxy.size.width > 0, proxy.size.height > 0 else { return false }
        for axis in [Axis.horizontal, .vertical] {
            let space = NamedCoordinateSpace.scrollView(axis: axis)
            guard let viewport = proxy.bounds(of: space) else { continue }
            if CGRect(origin: .zero, size: viewport.size).intersection(proxy.frame(in: space)).isEmpty { return false }
        }
        return true
    }
}

/// Full width at 16:9, as upstream's `width: 100%; aspect-ratio: 16 / 9`.
private struct YouTubeBounds: Shape {
    let radius: CGFloat

    func sizeThatFits(_ proposal: ProposedViewSize) -> CGSize {
        let width = layoutPoints(proposal.width ?? 240)
        return CGSize(width: width, height: layoutPoints(width * 9 / 16))
    }

    func path(in rect: CGRect) -> Path {
        Path(roundedRect: rect, cornerRadius: min(radius, min(rect.width, rect.height) / 2), style: .circular)
    }
}

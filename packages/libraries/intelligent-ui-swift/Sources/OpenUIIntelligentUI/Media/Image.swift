// Image: upstream's lib/Image over components/Photo. A box at the width it is
// given and its aspect ratio (0.2 to 5, else 1.5; a media Row's 4:3), filled
// with the theme's empty-photo colour. A settled http(s) URL or data: URI
// (upstream's `mediaUrl()`) loads once the box is on screen and in its scroll
// viewport, under the photo budget's limits; loading shimmers and the photo
// fades in. A missing, refused or failed source shows the empty glyph with the
// alt text as its accessibility label.
import OpenUI
import SwiftUI

/// How a photo fills its box.
enum OIUFit: String, OpenUIChoice {
    case cover, contain
}

/// Photo from a URL the user or a tool gave; never invent a URL. If it fails to load, an empty photo placeholder shows. aspectRatio is 0.2 to 5 (default 1.5).
@OpenUIName("Image")
@OpenUIComponent
struct OIUImage: View {
    var src: String
    var alt: String
    var aspectRatio: Double?
    var radius: OIURadius?
    var fit: OIUFit?
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.usesMediaPhotoRatio) private var usesMediaPhotoRatio
    @Environment(\.openUIIsStreaming) private var isStreaming
    @State private var failedSource: String? = nil

    /// Upstream's ratio: strictly between 0.2 and 5, else 1.5.
    static func ratio(_ value: Double?) -> CGFloat {
        guard let value, value > 0.2, value < 5 else { return 1.5 }
        return value
    }

    var body: some View {
        let ratio = usesMediaPhotoRatio ? mediaPhotoRatio : Self.ratio(aspectRatio)
        // `radius(props.radius ?? "lg")`.
        let corner = radius == nil ? theme.radiusLg : Radius(radius).map(theme.radius) ?? 0
        let bounds = PhotoBounds(ratio: ratio, radius: layoutPoints(corner))
        let label = JSWhitespace.trim(alt)
        let address = JSWhitespace.trim(src)
        // Wait for the message to settle, so a half-streamed address is never requested.
        let source = isStreaming || address == failedSource ? nil : PhotoSource(address)
        bounds.fill(theme.photoEmpty.color)
            .overlay {
                if let source {
                    PhotoContent(source: source, fit: fit == .contain ? .fit : .fill, alt: label) {
                        failedSource = address
                    }
                    .id(source)
                } else {
                    EmptyPhoto()
                        .accessibilityElement(children: .ignore)
                        .accessibilityAddTraits(.isImage)
                        .accessibilityLabel(Text(verbatim: label))
                }
            }
            .clipContainer(to: bounds)
    }
}

/// The themed empty glyph: Lucide's image at 26 points, stroke 1.5.
struct EmptyPhoto: View {
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        if let glyph = LucideDrawing(name: "image", tint: theme.photoEmptyIcon.color, lineWidth: 1.5) {
            glyph.frame(width: 26, height: 26)
        }
    }
}

/// The photo's box: the proposed width, as CSS gives a block, and the height
/// its ratio gives.
struct PhotoBounds: Shape {
    let ratio: CGFloat
    let radius: CGFloat

    func sizeThatFits(_ proposal: ProposedViewSize) -> CGSize {
        let width = layoutPoints(proposal.width ?? 240)
        return CGSize(width: width, height: layoutPoints(width / ratio))
    }

    func path(in rect: CGRect) -> Path {
        Path(roundedRect: rect, cornerRadius: min(radius, min(rect.width, rect.height) / 2))
    }
}

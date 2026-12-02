// Resource bounds for Image's photos (openui-rs's PhotoLimits; its Image
// limits table in CONFORMANCE.md #173). The SVG and AppKit viewport limits
// are gone with the SVG rasteriser and the AppKit probe.
enum PhotoLimits {
    // Keep per-budget load work, retained rasters, and pending continuations bounded.
    static let concurrentLoads = 4
    static let budgetRasterBytes = 32 * 1024 * 1024
    static let decodedImageBytes = 8 * 1024 * 1024
    static let queuedLoads = 4_096

    // Limit buffered data and the lifetime and reach of each request. A data:
    // URI's bytes count against the same body limit.
    static let bodyBytes = 8 * 1024 * 1024
    static let inactivityTimeout = 5.0
    static let resourceTimeout = 15.0
    static let redirects = 20

    // Bound decoder work and downsample the retained raster.
    static let sourceAxis = 8_192
    static let sourcePixels = 16_777_216
    static let thumbnailAxis = 1_024

    // Limit animation work and storage, and normalize extreme timings.
    static let animationFrames = 60
    static let animationBytes = 8 * 1024 * 1024
    static let shortFrameDelay = 0.02
    static let replacementFrameDelay = 0.1
    static let longFrameDelay = 60.0
    static let animationRepeats = 1...65_535
}

// The YouTube player's rules (openui-rs's YouTube.swift, #184): upstream's
// video id pattern, the embed address built from the id alone, and what the
// player admits. The player is its own locked-down WebKit view, not HtmlView:
// its top frame is the embed page itself, and it admits nothing else.
import Foundation
import SwiftUI

/// The video id upstream takes from `video` with
/// `/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([\w-]{11})|^([\w-]{11})$/`
/// after JavaScript's `trim`: eleven of `[A-Za-z0-9_-]` (JavaScript's `\w` is
/// ASCII) after the leftmost prefix, on any host, or the whole input.
struct YouTubeEmbed: Hashable, Sendable {
    static let idLength = 11
    private static let prefixes = ["youtu.be/", "?v=", "&v=", "/embed/", "/shorts/"].map { Array($0.unicodeScalars) }

    let id: String

    init?(video: String) {
        let scalars = Array(JSWhitespace.trim(video).unicodeScalars)
        if scalars.count == Self.idLength, scalars.allSatisfy(Self.isIDScalar) {
            id = Self.string(scalars[...])
            return
        }
        // One pass over the input, trying each prefix at each position.
        var rest = scalars[...]
        while !rest.isEmpty {
            for prefix in Self.prefixes where rest.starts(with: prefix) {
                let candidate = rest.dropFirst(prefix.count).prefix(Self.idLength)
                if candidate.count == Self.idLength, candidate.allSatisfy(Self.isIDScalar) {
                    id = Self.string(candidate)
                    return
                }
            }
            rest = rest.dropFirst()
        }
        return nil
    }

    /// `https://www.youtube-nocookie.com/embed/<id>`, or the same path on
    /// a test's loopback origin. Nothing of the model's input but the id.
    func address(on origin: YouTubeEmbedOrigin) -> URL? {
        var parts = URLComponents()
        parts.scheme = origin.scheme
        parts.host = origin.host
        parts.port = origin.port
        parts.path = "/embed/" + id
        return parts.url
    }

    private static func isIDScalar(_ scalar: Unicode.Scalar) -> Bool {
        switch scalar {
        case "A"..."Z", "a"..."z", "0"..."9", "_", "-": true
        default: false
        }
    }

    private static func string(_ scalars: ArraySlice<Unicode.Scalar>) -> String {
        var text = String.UnicodeScalarView()
        text.append(contentsOf: scalars)
        return String(text)
    }
}

/// Where the player loads the embed page from. Only tests change it, to a
/// loopback fixture; no automated test loads the real YouTube.
struct YouTubeEmbedOrigin: Hashable, Sendable {
    let scheme: String
    let host: String
    let port: Int?

    static let noCookie = YouTubeEmbedOrigin(scheme: "https", host: "www.youtube-nocookie.com", port: nil)
}

extension EnvironmentValues {
    /// Where the player loads the embed page from; tests point it at a loopback fixture.
    @Entry var youTubeEmbedOrigin = YouTubeEmbedOrigin.noCookie
}

/// What the player does with each navigation. Upstream's iframe has
/// `sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"`:
/// no top navigation, and a popup opens in a new tab. Here the top frame is
/// the embed page, admitted at its exact address only; every other
/// navigation, redirect and frame is refused. A new window the person opens
/// with a real click ("Watch on YouTube", the title, the logo) goes to the
/// default browser, as upstream's popup would open a tab, but only for https
/// on YouTube's own hosts (the maintainer's ruling, stricter than upstream).
enum YouTubePlayerPolicy {
    enum Target: Hashable, CustomStringConvertible {
        case topFrame
        case childFrame
        /// A link with a new-window target, or `window.open`.
        /// `userActivated` means there was a real mouse-down in the player
        /// within the last `clickWindow` (one second) that no earlier
        /// hand-off has used up. A script's `a.click()` with no such
        /// mouse-down is refused; one within the second still counts, once.
        case newWindow(userActivated: Bool)

        var description: String {
            switch self {
            case .topFrame: "the top frame"
            case .childFrame: "a child frame"
            case let .newWindow(userActivated): "a new window (user activated: \(userActivated))"
            }
        }
    }

    enum Decision: Hashable {
        case allow
        case refuse
        case openInBrowser(URL)
    }

    static func decide(_ url: URL?, in target: Target, admitting address: URL) -> Decision {
        guard let url else { return .refuse }
        switch target {
        case .topFrame:
            return url.absoluteString == address.absoluteString ? .allow : .refuse
        case .childFrame, .newWindow(userActivated: false):
            return .refuse
        case .newWindow(userActivated: true):
            guard url.scheme?.lowercased() == "https", url.port == nil || url.port == 443,
                  isYouTubeHost(url.host(percentEncoded: true)) else { return .refuse }
            return .openInBrowser(url)
        }
    }

    /// `youtube.com`, any subdomain of it, or `youtu.be`, compared label by
    /// label on the host URL parsing gives: no empty label (so no trailing
    /// dot), only ASCII letters, digits and hyphens (so no Unicode or
    /// punycode look-alike reaches the comparison as YouTube's own name).
    static func isYouTubeHost(_ host: String?) -> Bool {
        guard let host, !host.isEmpty, host.utf8.count <= 253 else { return false }
        let labels = host.lowercased().split(separator: ".", omittingEmptySubsequences: false)
        guard labels.allSatisfy({ label in
            !label.isEmpty && label.utf8.allSatisfy { byte in
                (UInt8(ascii: "a")...UInt8(ascii: "z")).contains(byte) || (UInt8(ascii: "0")...UInt8(ascii: "9")).contains(byte)
                    || byte == UInt8(ascii: "-")
            }
        }) else { return false }
        if labels == ["youtu", "be"] { return true }
        return labels.count >= 2 && labels.suffix(2).elementsEqual(["youtube", "com"])
    }

    /// How long after a real mouse-down in the player a new window may be
    /// handed off.
    static let clickWindow: TimeInterval = 1

    /// Whether a mouse-down at `click` (an event timestamp, system uptime)
    /// is recent at `now`.
    static func isRecentClick(at click: TimeInterval?, now: TimeInterval) -> Bool {
        guard let click else { return false }
        return now >= click && now - click <= clickWindow
    }

    /// A response is shown only for the embed address in the top frame, and
    /// only as a page: a redirect the request policy did not see never draws,
    /// and nothing is ever downloaded.
    static func admitsResponse(from url: URL?, topFrame: Bool, canShow: Bool = true, attachment: Bool = false,
                               admitting address: URL) -> Bool {
        topFrame && canShow && !attachment && url?.absoluteString == address.absoluteString
    }

    /// Server trust takes WebKit's default checks; every other challenge
    /// (Basic, Digest, NTLM, Negotiate, client certificate) is cancelled, so
    /// no sheet asks the person for credentials.
    static func disposition(forChallenge method: String) -> URLSession.AuthChallengeDisposition {
        method == NSURLAuthenticationMethodServerTrust ? .performDefaultHandling : .cancelAuthenticationChallenge
    }
}


// Where a photo comes from and how its bytes arrive: upstream's `mediaUrl()`
// (shared/url.ts) admits an http(s) URL or a data: URI. A web address is
// fetched by an ephemeral session with no cookies, credentials, cache or
// referrer (openui-rs's PhotoLoader, CONFORMANCE.md #173 and #288); a data:
// URI's bytes are decoded in place under the same body limit, never fetched.
import Foundation
import os

enum PhotoSource: Hashable, Sendable {
    /// An absolute http(s) address with a host and no credentials.
    case web(URL)
    /// A data: URI's text after `data:`, up to any fragment.
    case inline(String)

    init?(_ text: String) {
        if let url = webURL(text) {
            guard Self.admits(url) else { return nil }
            self = .web(url)
        } else if let payload = Self.dataPayload(text) {
            self = .inline(payload)
        } else {
            return nil
        }
    }

    static func admits(_ url: URL) -> Bool {
        guard let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https",
              let host = url.host(percentEncoded: false), !host.isEmpty else { return false }
        return url.user(percentEncoded: false) == nil && url.password(percentEncoded: false) == nil
    }

    /// `new URL(text.trim())` with the `data:` protocol: the URL parser drops
    /// leading and trailing C0 controls and spaces, and every tab and newline.
    private static func dataPayload(_ text: String) -> String? {
        let trimmed = JSWhitespace.trim(text).trimmingCharacters(in: CharacterSet(charactersIn: "\u{0}"..." "))
        let scalars = trimmed.unicodeScalars.filter { $0 != "\t" && $0 != "\n" && $0 != "\r" }
        guard scalars.count >= 5,
              String(String.UnicodeScalarView(scalars.prefix(5))).lowercased() == "data:" else { return nil }
        let rest = scalars.dropFirst(5).prefix { $0 != "#" }
        return String(String.UnicodeScalarView(rest))
    }

    /// Fetch's data: URL processor: the bytes after the first comma,
    /// percent-decoded, then base64-decoded when the type ends in `;base64`.
    /// Nil for a malformed URI or more than `PhotoLimits.bodyBytes` bytes.
    static func dataBytes(_ payload: String) -> Data? {
        // Bound the work before decoding: percent-encoding at most triples a byte.
        guard payload.utf8.count <= 3 * PhotoLimits.bodyBytes + 1_024,
              let comma = payload.utf8.firstIndex(of: UInt8(ascii: ",")) else { return nil }
        let type = payload[..<comma].trimmingCharacters(in: .whitespaces).lowercased()
        let body = percentDecoded(payload.utf8[payload.utf8.index(after: comma)...])
        var bytes = body
        if let semicolon = type.lastIndex(of: ";"),
           type[type.index(after: semicolon)...].trimmingCharacters(in: .whitespaces) == "base64" {
            guard let decoded = forgivingBase64(body) else { return nil }
            bytes = decoded
        }
        return bytes.count <= PhotoLimits.bodyBytes ? bytes : nil
    }

    private static func percentDecoded(_ utf8: Substring.UTF8View) -> Data {
        func hex(_ byte: UInt8) -> UInt8? {
            switch byte {
            case 0x30...0x39: byte - 0x30
            case 0x41...0x46: byte - 0x37
            case 0x61...0x66: byte - 0x57
            default: nil
            }
        }
        guard utf8.contains(UInt8(ascii: "%")) else { return Data(utf8) }
        var out = Data()
        out.reserveCapacity(utf8.count)
        var index = utf8.startIndex
        while index != utf8.endIndex {
            let byte = utf8[index]
            let first = utf8.index(after: index)
            if byte == UInt8(ascii: "%"), first != utf8.endIndex, let high = hex(utf8[first]) {
                let second = utf8.index(after: first)
                if second != utf8.endIndex, let low = hex(utf8[second]) {
                    out.append(high << 4 | low)
                    index = utf8.index(after: second)
                    continue
                }
            }
            out.append(byte)
            index = first
        }
        return out
    }

    /// The forgiving-base64 decode of the Infra standard.
    private static func forgivingBase64(_ data: Data) -> Data? {
        // ASCII whitespace: tab, newline, form feed, carriage return, space.
        var text = data.contains(where: { $0 <= 0x20 })
            ? data.filter { $0 != 0x09 && $0 != 0x0A && $0 != 0x0C && $0 != 0x0D && $0 != 0x20 } : data
        if text.count % 4 == 0 {
            if text.last == UInt8(ascii: "=") { text.removeLast() }
            if text.last == UInt8(ascii: "=") { text.removeLast() }
        }
        guard text.count % 4 != 1 else { return nil }
        while text.count % 4 != 0 { text.append(UInt8(ascii: "=")) }
        return Data(base64Encoded: text)
    }
}

enum PhotoLoader {
    private static let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = PhotoLimits.inactivityTimeout
        configuration.timeoutIntervalForResource = PhotoLimits.resourceTimeout
        configuration.urlCache = nil
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCredentialStorage = nil
        return URLSession(configuration: configuration, delegate: PhotoAuthentication(), delegateQueue: nil)
    }()

    // Keep network iteration and decoding off SwiftUI's main actor.
    @concurrent static func load(_ source: PhotoSource, size: PhotoSize) async -> PhotoRaster? {
        switch source {
        case let .inline(payload):
            guard !Task.isCancelled, let bytes = PhotoSource.dataBytes(payload) else { return nil }
            return PhotoRaster.decode(bytes, size: size)
        case let .web(url):
            return await fetch(url, size: size)
        }
    }

    private static func fetch(_ url: URL, size: PhotoSize) async -> PhotoRaster? {
        do {
            try Task.checkCancellation()
            let redirects = PhotoRedirects(url)
            let (bytes, response) = try await session.bytes(for: request(to: url), delegate: redirects)
            let task = bytes.task
            defer { task.cancel() }
            guard response is HTTPURLResponse, !redirects.refused,
                  response.expectedContentLength <= PhotoLimits.bodyBytes else { return nil }
            return try await withTaskCancellationHandler {
                var body = Data()
                var input = bytes.makeAsyncIterator()
                for _ in 0...PhotoLimits.bodyBytes {
                    guard let byte = try await input.next() else {
                        return Task.isCancelled ? nil : PhotoRaster.decode(body, size: size)
                    }
                    guard body.count < PhotoLimits.bodyBytes else { return nil }
                    body.append(byte)
                }
                return nil
            } onCancel: {
                task.cancel()
            }
        } catch {
            return nil
        }
    }

    fileprivate static func request(to url: URL) -> URLRequest {
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        request.httpShouldHandleCookies = false
        // CFNetwork supplies process and locale defaults for unset headers.
        request.setValue("Image", forHTTPHeaderField: "User-Agent")
        request.setValue("*", forHTTPHeaderField: "Accept-Language")
        return request
    }
}

final class PhotoRedirects: NSObject, URLSessionTaskDelegate {
    private struct Route {
        var visited: Set<URL>
        var refused = false
    }

    private let route: OSAllocatedUnfairLock<Route>
    var refused: Bool { route.withLock { $0.refused } }

    init(_ url: URL) {
        route = OSAllocatedUnfairLock(initialState: Route(visited: [Self.withoutFragment(url)]))
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        let destination = route.withLock { route -> URL? in
            // Check the original Location as well as CFNetwork's proposed URL.
            guard let from = response.url, let location = response.value(forHTTPHeaderField: "Location"),
                  let resolved = URL(string: location, relativeTo: from)?.absoluteURL, PhotoSource.admits(resolved),
                  let url = request.url, PhotoSource.admits(url),
                  route.visited.count <= PhotoLimits.redirects, route.visited.insert(Self.withoutFragment(url)).inserted else {
                route.refused = true
                return nil
            }
            return url
        }
        completionHandler(destination.map { PhotoLoader.request(to: $0) })
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping @Sendable (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        completionHandler(PhotoAuthentication.disposition(for: challenge), nil)
    }

    private static func withoutFragment(_ url: URL) -> URL {
        var parts = URLComponents(url: url, resolvingAgainstBaseURL: true)
        parts?.fragment = nil
        return parts?.url ?? url
    }
}

final class PhotoAuthentication: NSObject, URLSessionDelegate {
    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping @Sendable (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        completionHandler(Self.disposition(for: challenge), nil)
    }

    static func disposition(for challenge: URLAuthenticationChallenge) -> URLSession.AuthChallengeDisposition {
        // TLS uses system trust. Both delegate entry points refuse
        // credential-bearing challenges, including client certificates.
        challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust
            ? .performDefaultHandling : .rejectProtectionSpace
    }
}

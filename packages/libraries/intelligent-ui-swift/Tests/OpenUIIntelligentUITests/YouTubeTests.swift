// YouTube (#184): upstream's id pattern and embed address, the player's
// navigation rules and WebKit configuration, and the drawn player on a
// loopback stand-in for youtube-nocookie.com. Ported from openui-rs's
// YouTubeTests and YouTubePlayerTests; no test reaches the internet.
#if os(macOS)
import AppKit
import OpenUI
import SwiftUI
import WebKit
import XCTest
@testable import OpenUIIntelligentUI

/// Each input with the embed address upstream builds for it, or nil where
/// upstream's component returns null (computed by openui-rs from the regex in
/// the pinned YouTube.tsx under Bun).
let youTubeAddressCases: [(video: String, address: String?)] = [
    ("dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"),
    ("  dQw4w9WgXcQ \n", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"),
    ("\u{FEFF}dQw4w9WgXcQ\u{3000}", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"),
    ("_-_-_-_-_-_", "https://www.youtube-nocookie.com/embed/_-_-_-_-_-_"),
    ("https://youtu.be/dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"),
    ("youtu.be/dQw4w9WgXcQ?t=42", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"),
    ("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"),
    ("https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"),
    ("https://www.youtube.com/embed/dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"),
    ("https://www.youtube.com/shorts/abcDEF_-123", "https://www.youtube-nocookie.com/embed/abcDEF_-123"),
    ("https://example.com/page?v=dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"),
    ("?v=dQw4w9WgXcQXYZ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"),
    ("https://youtu.be/AAAAAAAAAAA?v=BBBBBBBBBBB", "https://www.youtube-nocookie.com/embed/AAAAAAAAAAA"),
    ("x/embed/BBBBBBBBBBB youtu.be/AAAAAAAAAAA", "https://www.youtube-nocookie.com/embed/BBBBBBBBBBB"),
    ("", nil),
    ("   ", nil),
    ("dQw4w9WgXc", nil),
    ("dQw4w9WgXcQQ", nil),
    ("dQw4w9 WgXcQ", nil),
    ("https://youtu.be/short", nil),
    ("https://vimeo.com/123456789", nil),
    ("dQw4w9WgXcQ\u{85}", nil),
    ("#v=dQw4w9WgXcQ", nil),
    ("YOUTU.BE/dQw4w9WgXcQ", nil),
    ("embed/dQw4w9WgXcQ", nil),
    ("https://youtu.be/dQw4w9WgXc\u{661}", nil),
]

@MainActor
final class YouTubeTests: XCTestCase {
    func testEachAcceptedFormOfIdOrURLYieldsTheNoCookieEmbedAddress() {
        for (video, address) in youTubeAddressCases {
            XCTAssertEqual(YouTubeEmbed(video: video)?.address(on: .noCookie)?.absoluteString, address,
                           String(reflecting: video))
        }
        let long = String(repeating: "/embed/short?", count: 20_000) + "youtu.be/dQw4w9WgXcQ"
        XCTAssertEqual(YouTubeEmbed(video: long)?.id, "dQw4w9WgXcQ")
    }

    func testTheAddressTakesOnlyTheParsedIdOnTheOriginItIsGiven() throws {
        let embed = try XCTUnwrap(YouTubeEmbed(video: "http://127.0.0.1:9/elsewhere?v=dQw4w9WgXcQ&next=/evil"))
        let loopback = YouTubeEmbedOrigin(scheme: "http", host: "127.0.0.1", port: 8123)
        XCTAssertEqual(embed.address(on: loopback)?.absoluteString, "http://127.0.0.1:8123/embed/dQw4w9WgXcQ")
        XCTAssertEqual(OIUYouTube.title(nil), "YouTube video")
        XCTAssertEqual(OIUYouTube.title(""), "YouTube video")
        XCTAssertEqual(OIUYouTube.title("Launch talk"), "Launch talk")
    }

    func testNavigationRulesAdmitOnlyTheEmbedAndHandClickedNewWindowsToTheBrowser() throws {
        let address = try XCTUnwrap(URL(string: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"))
        let watch = try XCTUnwrap(URL(string: "https://www.youtube.com/watch?v=dQw4w9WgXcQ"))
        let cases: [(String?, YouTubePlayerPolicy.Target, YouTubePlayerPolicy.Decision)] = [
            (address.absoluteString, .topFrame, .allow),
            ("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1", .topFrame, .refuse),
            ("http://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", .topFrame, .refuse),
            (watch.absoluteString, .topFrame, .refuse),
            (nil, .topFrame, .refuse),
            (address.absoluteString, .childFrame, .refuse),
            (watch.absoluteString, .newWindow(userActivated: true), .openInBrowser(watch)),
            (watch.absoluteString, .newWindow(userActivated: false), .refuse),
            ("http://www.youtube.com/watch?v=dQw4w9WgXcQ", .newWindow(userActivated: true), .refuse),
            ("javascript:alert(1)", .newWindow(userActivated: true), .refuse),
            ("https://youtube.com.evil.example/", .newWindow(userActivated: true), .refuse),
            ("https://youtu.be/x", .newWindow(userActivated: true), .openInBrowser(URL(string: "https://youtu.be/x")!)),
        ]
        for (text, target, expected) in cases {
            XCTAssertEqual(YouTubePlayerPolicy.decide(text.flatMap(URL.init(string:)), in: target, admitting: address), expected,
                           "\(text ?? "nil") in \(target)")
        }
        XCTAssertFalse(YouTubePlayerPolicy.isYouTubeHost("y\u{43E}utube.com"))
        XCTAssertFalse(YouTubePlayerPolicy.isYouTubeHost("youtube.com."))
        XCTAssert(YouTubePlayerPolicy.isRecentClick(at: 99, now: 100))
        XCTAssertFalse(YouTubePlayerPolicy.isRecentClick(at: 98.9, now: 100))
        XCTAssertEqual(YouTubePlayerPolicy.disposition(forChallenge: NSURLAuthenticationMethodHTTPBasic), .cancelAuthenticationChallenge)
        XCTAssertFalse(YouTubePlayerPolicy.admitsResponse(from: address, topFrame: true, attachment: true, admitting: address))
    }

    func testEachPlayerHasItsOwnEphemeralStoreAndNoReferrer() throws {
        let first = YouTubePlayerBrowser.configuration(), second = YouTubePlayerBrowser.configuration()
        for configuration in [first, second] {
            XCTAssertFalse(configuration.websiteDataStore.isPersistent)
            XCTAssertFalse(configuration.preferences.javaScriptCanOpenWindowsAutomatically)
            XCTAssertEqual(configuration.mediaTypesRequiringUserActionForPlayback, .all)
            XCTAssert(configuration.userContentController.userScripts.isEmpty)
        }
        XCTAssert(first.websiteDataStore !== second.websiteDataStore)
        let request = YouTubePlayerBrowser.request(for: try XCTUnwrap(URL(string: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")))
        XCTAssertNil(request.value(forHTTPHeaderField: "Referer"))
        let menu = NSMenu()
        menu.addItem(withTitle: "Open Link in New Window", action: nil, keyEquivalent: "")
        YouTubePlayerBrowser.PlayerWebView.scrub(menu)
        XCTAssert(menu.items.isEmpty)
    }

    func testTheVideoFillsTheWidthAtSixteenByNineAndAnUnknownInputDrawsNothing() throws {
        let drawn = Drawn(#"root = Col([YouTube("not a video"), YouTube("dQw4w9WgXcQ", "Talk")], 0)"#, width: 320, height: 400,
                          streaming: true)
        XCTAssertEqual(try drawn.frame(1).size, CGSize(width: 320, height: 180))
        XCTAssertNil(try? drawn.frame(0).size.height.nonZero)
        XCTAssert(try drawn.pixel(160, 90).isClose(to: Pixel(r: 0, g: 0, b: 0, a: 255)))
    }

    /// The player loads its embed address from the loopback stand-in once the
    /// message has settled, with no Referer, and nothing else.
    func testThePlayerLoadsOnlyTheEmbedOnceSettled() throws {
        let server = try YouTubeLoopback.start(page: "<!doctype html><title>Player</title><p>Player</p>")
        defer { server.stop() }
        let program = #"root = Col([YouTube("https://youtu.be/dQw4w9WgXcQ", "Talk")], 0)"#
        let drawn = Drawn(program, width: 320, height: 300, streaming: true) { $0.youTubeEmbedOrigin = server.origin }
        drawn.settle(0.5)
        XCTAssertEqual(server.requests, [])
        drawn.update(program)
        let deadline = Date().addingTimeInterval(10)
        while server.requests.isEmpty, Date() < deadline { drawn.settle(0.2) }
        XCTAssertEqual(server.requests.first, "/embed/dQw4w9WgXcQ")
        XCTAssertFalse(server.requests.contains("Referer"))
    }
}

private extension CGFloat {
    var nonZero: CGFloat? { self == 0 ? nil : self }
}

/// A loopback stand-in for youtube-nocookie.com: `/embed/<id>` serves the
/// test's page; every request is logged with any Referer.
@MainActor final class YouTubeLoopback {
    let origin: YouTubeEmbedOrigin
    private let directory: URL
    private let server: Process

    var requests: [String] {
        let log = (try? String(contentsOf: directory.appending(path: "requests"), encoding: .utf8)) ?? ""
        return log.split(separator: "\n").map(String.init)
    }

    static func start(page: String) throws -> YouTubeLoopback {
        let directory = FileManager.default.temporaryDirectory.appending(path: "YouTube-\(UUID())")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
        try page.write(to: directory.appending(path: "page.html"), atomically: true, encoding: .utf8)
        let server = Process()
        server.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        server.currentDirectoryURL = directory
        server.arguments = ["-c", script]
        let output = Pipe()
        server.standardOutput = output
        try server.run()
        var line = Data()
        while !line.contains(10) {
            let bytes = output.fileHandleForReading.availableData
            if bytes.isEmpty { break }
            line.append(bytes)
        }
        guard let newline = line.firstIndex(of: 10), let port = Int(String(decoding: line[..<newline], as: UTF8.self)) else {
            server.terminate()
            throw LookupError(description: "the YouTube fixture gave no port")
        }
        return YouTubeLoopback(origin: YouTubeEmbedOrigin(scheme: "http", host: "127.0.0.1", port: port),
                               directory: directory, server: server)
    }

    private init(origin: YouTubeEmbedOrigin, directory: URL, server: Process) {
        self.origin = origin
        self.directory = directory
        self.server = server
    }

    func stop() {
        if server.isRunning {
            server.terminate()
            server.waitUntilExit()
        }
        try? FileManager.default.removeItem(at: directory)
    }

    private static let script = #"""
    import http.server
    import pathlib
    import threading

    log_lock = threading.Lock()

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            with log_lock, open("requests", "a") as log:
                log.write(self.path + "\n")
                if "Referer" in self.headers:
                    log.write("Referer\n")
            if self.path.startswith("/embed/"):
                body = pathlib.Path("page.html").read_bytes()
                kind = "text/html; charset=utf-8"
            else:
                body = b"not found"
                kind = "text/plain"
            self.send_response(200 if self.path.startswith("/embed/") else 404)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    print(server.server_port, flush=True)
    server.serve_forever()
    """#
}
#endif

// HtmlView drawn from OpenUI Lang programs: the page it builds, the height it
// takes, the placeholder while streaming, and what the sandbox refuses.
// Ported from openui-rs's HtmlViewTests. Nothing here reaches the internet:
// the only address a page asks for is a listener on 127.0.0.1 that counts the
// requests it gets.
#if os(macOS)
import Foundation
import Network
import OpenUI
import SwiftUI
import WebKit
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class HtmlViewTests: XCTestCase {
    // MARK: The page

    func testUpstreamPolicyAndBasePagePrecedeModelHTML() {
        let markup = #"<script>document.body.append("hello & goodbye")</script>"#
        let page = HtmlViewDocument(html: markup, dark: true).page
        let expectedPolicy = """
        default-src 'none'; script-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://esm.sh; style-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://esm.sh https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src data: blob: https:; media-src data: blob:; connect-src https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://esm.sh; frame-src 'none'; form-action 'none'; base-uri 'none'
        """
        XCTAssert(page.hasPrefix("""
        <!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="\(expectedPolicy)"><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{color-scheme:dark}html,body{margin:0}body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}</style>
        """))
        XCTAssert(page.hasSuffix(markup))
        XCTAssert(HtmlViewDocument(html: "", dark: false).page.contains(":root{color-scheme:light}"))
    }

    func testModelMarkupStaysInsideTheSandboxedFrame() throws {
        let markup = #"</iframe><script>document.body.append("&quot;")</script>"#
        let wrapper = try HtmlViewDocument(html: markup, dark: false).wrapper()
        XCTAssert(wrapper.contains(#"<iframe sandbox="allow-scripts" referrerpolicy="no-referrer""#))
        XCTAssert(wrapper.contains(#"&lt;/iframe&gt;&lt;script&gt;document.body.append(&quot;&amp;quot;&quot;)&lt;/script&gt;"#))
        XCTAssertFalse(wrapper.contains(markup))
    }

    // MARK: Height

    func testReportedHeightFollowsContentAndClampsBothEnds() throws {
        let drawn = mount(#"<div id="panel" style="height:20px">short page</div>"#)
        let web = try webView(in: drawn)
        try requireText("short page", in: web)
        try requireHeight(80, in: drawn)
        for (css, height) in [("180px", CGFloat(180)), ("2500px", 2400), ("20px", 80)] {
            try run("document.getElementById('panel').style.height = '\(css)'", in: web)
            try requireHeight(height, in: drawn)
        }
    }

    func testFixedHeightClampsAndIgnoresPageReports() throws {
        let drawn = Drawn(#"""
        $height = 1
        root = Col([HtmlView("<div style='height:120px'>short page</div>", $height), HtmlView("<div>second page</div>", 3000)], 0)
        """#, height: 3000)
        try requireHeight(80, in: drawn)
        try requireHeight(2400, in: drawn, at: 1)
        let views = webViews(in: drawn)
        XCTAssertEqual(views.count, 2)
        let web = try XCTUnwrap(views.first { (try? requireText("short page", in: $0)) != nil })
        XCTAssertEqual(try drawn.frame(0).height, 80, "the page's own 120 is ignored while the height is fixed")
        drawn.update(#"""
        $height = 0
        root = Col([HtmlView("<div style='height:120px'>short page</div>", $height), HtmlView("<div>second page</div>", 3000)], 0)
        """#)
        try requireHeight(120, in: drawn)
        XCTAssert(webViews(in: drawn).contains { $0 === web }, "the same page fits itself once the height is unset")
    }

    func testStreamingShowsPlaceholderAtInitialHeightUntilCompletion() throws {
        let page = #"root = Col([HtmlView("<body><script>document.body.append('completed interactive page')</script>")], 0)"#
        let drawn = Drawn(page, streaming: true)
        XCTAssertEqual(drawn.mounted["HtmlView"], 1)
        XCTAssertEqual(try drawn.frame(0).height, 360)
        XCTAssert(webViews(in: drawn).isEmpty, "no page runs while the message streams")
        XCTAssert(try drawn.visibleText().contains { $0.contains("Preparing the interactive view") })
        drawn.update(page)
        let web = try webView(in: drawn)
        try requireText("completed interactive page", in: web)
        try requireHeight(80, in: drawn)
        XCTAssertEqual(try drawn.frame(0).width, 390, "the view takes its column's width")
    }

    // MARK: The sandbox

    func testInlineScriptRunsAndRequestsOutsidePolicyAreBlocked() throws {
        let server = try LoopbackListener.start()
        XCTAssert(wait { server.isReady }, "the loopback listener did not start")
        defer { server.stop() }
        let base = server.url
        let drawn = mount("""
        <body>
        <script>
        document.body.append('inline script ran');
        addEventListener('securitypolicyviolation', event => {
            if (event.disposition !== 'enforce' || !event.blockedURI.startsWith('http://127.0.0.1')) return;
            if (event.effectiveDirective === 'connect-src') document.body.append(' connection refused by policy');
            if (event.effectiveDirective.startsWith('script-src')) document.body.append(' external script refused by policy');
        });
        fetch('\(base)/data').catch(() => {});
        const image = new Image();
        image.onerror = () => document.body.append(' loopback image refused');
        image.src = '\(base)/image.svg';
        document.body.append(image);
        const script = document.createElement('script');
        script.src = '\(base)/script.js';
        document.head.append(script);
        try { eval("document.body.append(' eval was allowed')"); }
        catch (error) { if (error instanceof EvalError) document.body.append(' eval refused by policy'); }
        let parentReadable = false;
        try { parentReadable = !!parent.document; } catch {}
        if (!parentReadable && !window.webkit?.messageHandlers?.htmlViewHeight)
            document.body.append(' page cannot reach host');
        try { localStorage.setItem('k', 'v'); } catch { document.body.append(' storage unavailable'); }
        </script>
        """)
        let web = try webView(in: drawn)
        for text in ["inline script ran", "connection refused by policy", "loopback image refused",
                     "external script refused by policy", "eval refused by policy", "page cannot reach host",
                     "storage unavailable"] {
            try requireText(text, in: web)
        }
        XCTAssert(web.configuration.websiteDataStore.isPersistent == false)
        XCTAssertNil(web.url.flatMap { $0.host }, "the wrapper has no origin to share")
        XCTAssertEqual(server.requests, 0, "nothing reached the loopback listener")
    }

    func testNavigationAndNewWindowsStayInTheAdmittedPage() throws {
        let server = try LoopbackListener.start()
        XCTAssert(wait { server.isReady }, "the loopback listener did not start")
        defer { server.stop() }
        let base = server.url
        let drawn = mount("""
        <body><div id="status">admitted page</div>
        <form method="post" action="\(base)/form"><button>Submit</button></form>
        <script>
        function show(text) { document.querySelector('#status').textContent += ' ' + text; }
        try { top.location = '\(base)/script-top'; } catch {}
        if (window.open('\(base)/script-popup') === null) show('script popup blocked');
        try { document.querySelector('form').submit(); } catch {}
        const nested = document.createElement('iframe');
        nested.src = '\(base)/nested-frame';
        document.body.append(nested);
        setTimeout(() => { location.href = '\(base)/script-self'; show('self navigation tried'); }, 0);
        </script>
        """, height: 150)
        let web = try webView(in: drawn)
        try requireText("script popup blocked", in: web)
        try requireText("self navigation tried", in: web)
        let address = web.url
        XCTAssertEqual(server.requests, 0, "the page's own attempts reached nothing")
        // A top-level navigation from the host's own WKWebView is refused too.
        web.load(URLRequest(url: try XCTUnwrap(URL(string: "\(base)/host-navigation"))))
        let coordinator = try XCTUnwrap(web.navigationDelegate as? HtmlViewBrowser.Coordinator)
        XCTAssert(wait { coordinator.refusedNavigations.contains("\(base)/host-navigation") },
                  "refused: \(coordinator.refusedNavigations)")
        try requireText("admitted page", in: web)
        XCTAssertEqual(web.url, address)
        XCTAssertEqual(webViews(in: drawn), [web], "no new window opened")
        XCTAssertEqual(server.requests, 0, "nothing reached the loopback listener")
    }

    // MARK: Helpers

    /// A program with one HtmlView of this markup.
    private func mount(_ html: String, height: Int? = nil) -> Drawn {
        let literal = String(decoding: try! JSONEncoder().encode(html), as: UTF8.self)
        return Drawn("root = Col([HtmlView(\(literal), \(height.map(String.init) ?? "null"))], 0)", height: 2600)
    }

    /// Runs the main run loop until `condition` holds or `seconds` pass.
    private func wait(_ seconds: Double = 8, _ condition: () -> Bool) -> Bool {
        let deadline = Date().addingTimeInterval(seconds)
        while !condition() {
            if Date() > deadline { return false }
            RunLoop.main.run(until: Date().addingTimeInterval(0.05))
        }
        return true
    }

    private func webViews(in drawn: Drawn) -> [WKWebView] {
        var views: [WKWebView] = []
        var pending = drawn.window.contentView.map { [$0] } ?? []
        while let view = pending.popLast() {
            if let web = view as? WKWebView { views.append(web) } else { pending.append(contentsOf: view.subviews.reversed()) }
        }
        return views
    }

    private func webView(in drawn: Drawn) throws -> WKWebView {
        XCTAssert(wait { !webViews(in: drawn).isEmpty }, "no WebKit view mounted")
        return try XCTUnwrap(webViews(in: drawn).first)
    }

    private func requireHeight(_ height: CGFloat, in drawn: Drawn, at index: Int = 0,
                               file: StaticString = #filePath, line: UInt = #line) throws {
        let reached = wait { (try? drawn.frame(index).height) == height }
        XCTAssert(reached, "height \(height) at \(index); saw \(String(describing: try? drawn.frame(index).height))",
                  file: file, line: line)
        if !reached { throw LookupError(description: "height \(height)") }
    }

    /// Runs a script in the sandboxed page, in the isolated world (which shares its DOM).
    private func run(_ script: String, in web: WKWebView) throws {
        let coordinator = try XCTUnwrap(web.navigationDelegate as? HtmlViewBrowser.Coordinator)
        let frame = try XCTUnwrap(coordinator.documentFrame)
        var done = false
        web.evaluateJavaScript(script, in: frame, in: .defaultClient) { _ in done = true }
        XCTAssert(wait { done })
    }

    /// Waits until the sandboxed page's text contains `text`.
    private func requireText(_ text: String, in web: WKWebView, file: StaticString = #filePath, line: UInt = #line) throws {
        let coordinator = try XCTUnwrap(web.navigationDelegate as? HtmlViewBrowser.Coordinator)
        var last = ""
        var reading = false
        let found = wait {
            if last.contains(text) { return true }
            if !reading, let frame = coordinator.documentFrame {
                reading = true
                web.evaluateJavaScript("document.body?.innerText ?? ''", in: frame, in: .defaultClient) { result in
                    if case let .success(value as String) = result { last = value }
                    reading = false
                }
            }
            return false
        }
        if !found {
            XCTFail("no \(String(reflecting: text)) in the page's text \(String(reflecting: last))", file: file, line: line)
            throw LookupError(description: text)
        }
    }
}

/// A TCP listener on 127.0.0.1 that counts the requests it receives (a
/// connection that sends bytes) and answers none. WebKit may open a
/// connection speculatively without sending a request; that is not counted.
final class LoopbackListener: @unchecked Sendable {
    private let listener: NWListener
    private let lock = NSLock()
    private var count = 0
    private var ready = false

    private init() throws {
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
        listener = try NWListener(using: parameters)
    }

    /// `http://127.0.0.1:<port>`.
    var url: String { "http://127.0.0.1:\(listener.port?.rawValue ?? 0)" }
    var isReady: Bool { lock.withLock { ready } }
    var requests: Int { lock.withLock { count } }

    /// Starts listening; wait for `isReady` before using `url`.
    static func start() throws -> LoopbackListener {
        let server = try LoopbackListener()
        let queue = DispatchQueue(label: "HtmlViewTests.loopback")
        server.listener.newConnectionHandler = { [weak server] connection in
            connection.start(queue: queue)
            connection.receive(minimumIncompleteLength: 1, maximumLength: 4096) { [weak server] data, _, _, _ in
                if let server, let data, !data.isEmpty { server.lock.withLock { server.count += 1 } }
                connection.cancel()
            }
        }
        server.listener.stateUpdateHandler = { [weak server] state in
            if case .ready = state { server?.lock.withLock { server?.ready = true } }
        }
        server.listener.start(queue: queue)
        return server
    }

    func stop() { listener.cancel() }
}
#endif

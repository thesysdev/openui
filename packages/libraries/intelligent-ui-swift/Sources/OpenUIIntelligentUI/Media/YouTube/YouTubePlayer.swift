// The player's WebKit view (openui-rs's YouTubePlayerBrowser), on iOS and
// macOS. Its only load is the embed address YouTube builds from the parsed id.
// openui-rs follows the AppKit window (loads when it shows, closes the page
// when it closes); here the page opens when the view is made and closes when
// SwiftUI takes the view away, which stops the video. A new window the person
// opens with a real click or touch goes to SwiftUI's `openURL` (the default
// browser unless the host handles it), for YouTube's own https hosts only.
import SwiftUI
import WebKit

#if os(macOS)
typealias YouTubePlatformView = NSView
#else
typealias YouTubePlatformView = UIView
#endif

@MainActor
struct YouTubePlayerBrowser {
    let address: URL
    let title: String
    let handoff: @MainActor (URL) -> Void

    static func configuration() -> WKWebViewConfiguration {
        let configuration = WKWebViewConfiguration()
        // A new store per player: no cookie or storage is shared with another
        // player, with HtmlView, or with the person's browser, and nothing is
        // kept after the player closes.
        configuration.websiteDataStore = .nonPersistent()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        // Upstream's `allow` grants fullscreen and picture in picture.
        configuration.preferences.isElementFullscreenEnabled = true
        // No autoplay permission upstream: a video starts only on a click.
        configuration.mediaTypesRequiringUserActionForPlayback = .all
        #if os(iOS)
        // Play in the box, as the iframe does, rather than full screen.
        configuration.allowsInlineMediaPlayback = true
        configuration.allowsPictureInPictureMediaPlayback = true
        #endif
        return configuration
    }

    /// No Referer: upstream's iframe sends its page's origin under
    /// strict-origin-when-cross-origin, and the app's view has no origin.
    static func request(for address: URL) -> URLRequest {
        URLRequest(url: address)
    }

    func makeCoordinator() -> Coordinator {
        Coordinator(address: address, title: title, handoff: handoff)
    }

    /// Holds the web view; the page opens as soon as it exists.
    private func makeSurface(_ coordinator: Coordinator) -> YouTubePlatformView {
        let surface = YouTubePlatformView(frame: .zero)
        coordinator.open(in: surface)
        return surface
    }

    private func update(_ coordinator: Coordinator) {
        coordinator.title = title
        coordinator.handoff = handoff
    }

    /// Records the player's last real press, so a new window counts as
    /// clicked only right after one, and empties WebKit's context menu.
    final class PlayerWebView: WKWebView {
        private(set) var lastPress: TimeInterval?

        /// One real click opens at most one browser tab, as a browser uses up
        /// transient activation.
        func useUpClick() { lastPress = nil }

        #if os(macOS)
        override func mouseDown(with event: NSEvent) {
            lastPress = event.timestamp
            super.mouseDown(with: event)
        }

        override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) {
            Self.scrub(menu)
            super.willOpenMenu(menu, with: event)
        }

        static func scrub(_ menu: NSMenu) { menu.removeAllItems() }
        #else
        override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
            let view = super.hitTest(point, with: event)
            if let event, event.type == .touches, view != nil { lastPress = event.timestamp }
            return view
        }
        #endif
    }

    @MainActor final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        struct Record: Hashable {
            let url: URL?
            let target: YouTubePlayerPolicy.Target
            let decision: YouTubePlayerPolicy.Decision
        }

        /// The most recent decisions kept for inspection.
        static let recordLimit = 64
        /// How many times a page whose WebContent process ended is reopened.
        static let restartLimit = 1

        let address: URL
        var title: String {
            didSet { label() }
        }
        var handoff: @MainActor (URL) -> Void
        private(set) weak var webView: PlayerWebView?
        private weak var surface: YouTubePlatformView?
        private(set) var loads = 0
        private(set) var restarts = 0
        private(set) var closes = 0
        private(set) var records: [Record] = []
        private(set) var refusedResponses: [URL?] = []
        /// The JavaScript panels and file pickers answered without a sheet.
        private(set) var refusedPanels: [String] = []
        private(set) var cancelledChallenges: [String] = []

        init(address: URL, title: String, handoff: @escaping @MainActor (URL) -> Void) {
            self.address = address
            self.title = title
            self.handoff = handoff
        }

        private func label() {
            #if os(macOS)
            webView?.setAccessibilityLabel(title)
            #else
            webView?.accessibilityLabel = title
            #endif
        }

        /// Opens the page in `surface` unless it is open already.
        func open(in surface: YouTubePlatformView) {
            guard webView == nil else { return }
            self.surface = surface
            let web = PlayerWebView(frame: surface.bounds, configuration: YouTubePlayerBrowser.configuration())
            #if os(macOS)
            web.autoresizingMask = [.width, .height]
            #else
            web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            web.scrollView.isScrollEnabled = false
            #endif
            web.navigationDelegate = self
            web.uiDelegate = self
            web.allowsLinkPreview = false
            web.allowsBackForwardNavigationGestures = false
            surface.addSubview(web)
            webView = web
            label()
            loads += 1
            web.load(YouTubePlayerBrowser.request(for: address))
        }

        /// Closes the page: stops the video, ends picture in picture and
        /// fullscreen, and releases the web view.
        func close() {
            guard let web = webView else { return }
            closes += 1
            web.navigationDelegate = nil
            web.uiDelegate = nil
            web.pauseAllMediaPlayback(completionHandler: nil)
            web.closeAllMediaPresentations(completionHandler: nil)
            web.stopLoading()
            web.removeFromSuperview()
            webView = nil
        }

        private var recentClick: Bool {
            YouTubePlayerPolicy.isRecentClick(at: webView?.lastPress, now: ProcessInfo.processInfo.systemUptime)
        }

        private func record(_ url: URL?, _ target: YouTubePlayerPolicy.Target, _ decision: YouTubePlayerPolicy.Decision) {
            if records.count >= Self.recordLimit { records.removeFirst() }
            records.append(Record(url: url, target: target, decision: decision))
        }

        func decide(_ url: URL?, in target: YouTubePlayerPolicy.Target) -> YouTubePlayerPolicy.Decision {
            let decision = YouTubePlayerPolicy.decide(url, in: target, admitting: address)
            record(url, target, decision)
            if case let .openInBrowser(destination) = decision {
                webView?.useUpClick()
                handoff(destination)
            }
            return decision
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
            guard webView === self.webView else {
                decisionHandler(.cancel)
                return
            }
            let target: YouTubePlayerPolicy.Target = switch action.targetFrame?.isMainFrame {
            case true?: .topFrame
            case false?: .childFrame
            case nil: .newWindow(userActivated: action.navigationType == .linkActivated && recentClick)
            }
            decisionHandler(decide(action.request.url, in: target) == .allow ? .allow : .cancel)
        }

        func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                     decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void) {
            let url = response.response.url
            let disposition = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")
            let attachment = disposition?.trimmingCharacters(in: .whitespaces).lowercased().hasPrefix("attachment") == true
            guard webView === self.webView,
                  YouTubePlayerPolicy.admitsResponse(from: url, topFrame: response.isForMainFrame,
                                                     canShow: response.canShowMIMEType, attachment: attachment,
                                                     admitting: address) else {
                if refusedResponses.count >= Self.recordLimit { refusedResponses.removeFirst() }
                refusedResponses.append(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        func webView(_ webView: WKWebView, didReceive challenge: URLAuthenticationChallenge,
                     completionHandler: @escaping @MainActor (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
            let method = challenge.protectionSpace.authenticationMethod
            let disposition = YouTubePlayerPolicy.disposition(forChallenge: method)
            if disposition == .cancelAuthenticationChallenge {
                if cancelledChallenges.count >= Self.recordLimit { cancelledChallenges.removeFirst() }
                cancelledChallenges.append(method)
            }
            completionHandler(disposition, nil)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            guard webView === self.webView, let surface else { return }
            close()
            guard restarts < Self.restartLimit, surface.window != nil else { return }
            restarts += 1
            open(in: surface)
        }

        // Upstream's `allow` list grants no camera or microphone.
        func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                     initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                     decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void) {
            decisionHandler(.deny)
        }

        // Panels and pickers are answered at once, as if dismissed: no sheet.
        private func refusePanel(_ kind: String) {
            if refusedPanels.count >= Self.recordLimit { refusedPanels.removeFirst() }
            refusedPanels.append(kind)
        }

        func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor () -> Void) {
            refusePanel("alert")
            completionHandler()
        }

        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
            refusePanel("confirm")
            completionHandler(false)
        }

        func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (String?) -> Void) {
            refusePanel("prompt")
            completionHandler(nil)
        }

        #if os(macOS)
        // File pickers exist only on macOS; iOS's WebKit presents its own and
        // offers no delegate hook to answer them.
        func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
            refusePanel("open")
            completionHandler(nil)
        }
        #endif

        // `window.open`: handed off only after a real recent click. No window
        // is ever created here.
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if webView === self.webView { _ = decide(action.request.url, in: .newWindow(userActivated: recentClick)) }
            return nil
        }
    }
}

#if os(macOS)
extension YouTubePlayerBrowser: NSViewRepresentable {
    func makeNSView(context: Context) -> NSView { makeSurface(context.coordinator) }
    func updateNSView(_ surface: NSView, context: Context) { update(context.coordinator) }
    static func dismantleNSView(_ surface: NSView, coordinator: Coordinator) { coordinator.close() }
}
#else
extension YouTubePlayerBrowser: UIViewRepresentable {
    func makeUIView(context: Context) -> UIView { makeSurface(context.coordinator) }
    func updateUIView(_ surface: UIView, context: Context) { update(context.coordinator) }
    static func dismantleUIView(_ surface: UIView, coordinator: Coordinator) { coordinator.close() }
}
#endif

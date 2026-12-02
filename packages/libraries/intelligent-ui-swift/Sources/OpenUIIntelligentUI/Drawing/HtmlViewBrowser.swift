// The WebKit view HtmlView runs its page in. The trusted wrapper loads with
// no base URL (an opaque origin), in a non-persistent website data store, and
// the navigation delegate admits only the wrapper and its initial srcdoc: no
// link, script, form or host navigation, no new windows. The frame's height
// reports reach Swift through a script message handler in an isolated
// content world, which the sandboxed frame cannot reach.
import SwiftUI
import WebKit

#if os(macOS)
typealias HtmlViewSurface = NSView
typealias HtmlViewRepresentable = NSViewRepresentable
#else
typealias HtmlViewSurface = UIView
typealias HtmlViewRepresentable = UIViewRepresentable
#endif

struct HtmlViewBrowser: HtmlViewRepresentable {
    let document: HtmlViewDocument
    let title: String
    let autoSizing: Bool
    let onHeight: (Double) -> Void
    let onStop: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(autoSizing: autoSizing, onHeight: onHeight, onStop: onStop)
    }

    #if os(macOS)
    func makeNSView(context: Context) -> NSView { makeSurface(context.coordinator) }
    func updateNSView(_ surface: NSView, context: Context) { update(context.coordinator) }
    static func dismantleNSView(_ surface: NSView, coordinator: Coordinator) { coordinator.detach() }
    #else
    func makeUIView(context: Context) -> UIView { makeSurface(context.coordinator) }
    func updateUIView(_ surface: UIView, context: Context) { update(context.coordinator) }
    static func dismantleUIView(_ surface: UIView, coordinator: Coordinator) { coordinator.detach() }
    #endif

    /// A plain surface holding the web view, so dismantling can take the web
    /// view out even if SwiftUI keeps the surface.
    private func makeSurface(_ coordinator: Coordinator) -> HtmlViewSurface {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        #if os(iOS)
        configuration.allowsInlineMediaPlayback = true
        #endif

        let content = configuration.userContentController
        content.addUserScript(WKUserScript(source: Self.heightRelay(revision: coordinator.activeRevision),
                                           injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page))
        content.addUserScript(WKUserScript(source: Self.heightBridge,
                                           injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .defaultClient))
        content.add(coordinator, contentWorld: .defaultClient, name: "htmlViewHeight")

        let surface = HtmlViewSurface()
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = coordinator
        webView.uiDelegate = coordinator
        webView.allowsLinkPreview = false
        surface.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: surface.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: surface.trailingAnchor),
            webView.topAnchor.constraint(equalTo: surface.topAnchor),
            webView.bottomAnchor.constraint(equalTo: surface.bottomAnchor),
        ])
        coordinator.prepare(document, in: webView)
        update(coordinator)
        return surface
    }

    private func update(_ coordinator: Coordinator) {
        #if os(macOS)
        coordinator.webView?.setAccessibilityLabel(title)
        #else
        coordinator.webView?.accessibilityLabel = title
        #endif
        coordinator.onHeight = onHeight
        coordinator.onStop = onStop
        coordinator.setAutoSizing(autoSizing)
    }

    // The wrapper receives the frame's postMessage in the page world, as
    // upstream does. Both scripts run only in the trusted main frame.
    private static func heightRelay(revision: Int?) -> String {
        """
        (() => {
          let revision = \(revision.map(String.init) ?? "null");
          let pending;
          let scheduled = false;
          function measure() {
            if (revision !== null)
              document.querySelector("iframe")?.contentWindow?.postMessage("openui-intelligent-html-view-measure", "*");
          }
          globalThis.openUISetHeightRevision = value => {
            if (value === revision) return;
            revision = value;
            pending = undefined;
            measure();
          };
          addEventListener("message", event => {
            const frame = document.querySelector("iframe");
            const data = event.data;
            if (revision === null || !frame || event.source !== frame.contentWindow ||
                data?.type !== "openui-intelligent-html-view-height" ||
                !Number.isFinite(data.height)) return;
            pending = [revision, data.height];
            if (scheduled) return;
            scheduled = true;
            // Height reports still need to arrive when WebKit pauses painting.
            setTimeout(() => {
              scheduled = false;
              if (pending) {
                document.documentElement.setAttribute("data-openui-height", JSON.stringify(pending));
                document.dispatchEvent(new Event("openui-html-view-height-ready"));
              }
              pending = undefined;
            }, 0);
          });
          addEventListener("DOMContentLoaded", measure);
        })();
        """
    }

    // The two worlds share the wrapper DOM. Only the isolated world has the
    // Swift handler, and the opaque-origin frame cannot touch the wrapper DOM.
    private static let heightBridge = """
    document.addEventListener("openui-html-view-height-ready", () => {
      const report = document.documentElement.getAttribute("data-openui-height");
      if (report !== null)
        window.webkit.messageHandlers.htmlViewHeight.postMessage(JSON.parse(report));
    });
    """

    @MainActor final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        var onHeight: (Double) -> Void
        var onStop: () -> Void
        private(set) weak var webView: WKWebView?
        /// The sandboxed frame, once admitted (for tests).
        private(set) var documentFrame: WKFrameInfo?
        /// The last height the page reported, whether or not it was used.
        private(set) var lastHeight: Double?
        /// Every navigation the delegate refused, by URL (for tests).
        private(set) var refusedNavigations: [String] = []
        private var autoSizing: Bool
        private var revision = 0
        private var preparation: Task<Void, Never>?
        private var initialNavigation: WKNavigation?
        private var committed = false
        private var openedWrapper = false
        private var invalidated = false

        /// The revision height reports must carry, or nil while the height is fixed.
        var activeRevision: Int? { autoSizing ? revision : nil }

        init(autoSizing: Bool, onHeight: @escaping (Double) -> Void, onStop: @escaping () -> Void) {
            self.autoSizing = autoSizing
            self.onHeight = onHeight
            self.onStop = onStop
        }

        /// Builds the wrapper off the main actor (a long page escapes slowly),
        /// then loads it.
        func prepare(_ document: HtmlViewDocument, in webView: WKWebView) {
            self.webView = webView
            preparation = Task.detached(priority: .userInitiated) { [weak self] in
                guard let wrapper = try? document.wrapper() else { return }
                await self?.load(wrapper)
            }
        }

        private func load(_ wrapper: String) {
            guard !invalidated, let webView else { return }
            preparation = nil
            initialNavigation = webView.loadHTMLString(wrapper, baseURL: nil)
            if initialNavigation == nil { stop() }
        }

        func detach() {
            invalidate()
            guard let webView else { return }
            webView.navigationDelegate = nil
            webView.uiDelegate = nil
            webView.configuration.userContentController.removeScriptMessageHandler(
                forName: "htmlViewHeight", contentWorld: .defaultClient)
            webView.stopLoading()
            // Release the browser even if SwiftUI retains the empty surface.
            // No WebContent reply is needed.
            webView.removeFromSuperview()
        }

        private func invalidate() {
            invalidated = true
            preparation?.cancel()
            preparation = nil
        }

        private func stop() {
            guard !invalidated else { return }
            invalidate()
            onStop()
        }

        func setAutoSizing(_ enabled: Bool) {
            guard enabled != autoSizing, !invalidated else { return }
            autoSizing = enabled
            revision += 1
            if committed, let webView { updateHeightRelay(in: webView) }
        }

        private func updateHeightRelay(in webView: WKWebView) {
            let value = activeRevision.map(String.init) ?? "null"
            webView.evaluateJavaScript("globalThis.openUISetHeightRevision?.(\(value))", in: nil, in: .page) { [weak self] result in
                if case .failure = result { self?.handleFailure(nil, error: nil) }
            }
        }

        // MARK: WKNavigationDelegate

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
            let url = action.request.url?.absoluteString
            guard !invalidated, let target = action.targetFrame, let url else {
                refusedNavigations.append(url ?? "")
                decisionHandler(.cancel)
                return
            }
            // Admit only the trusted wrapper and its initial srcdoc.
            switch (target.isMainFrame, url) {
            case (true, "about:blank") where !openedWrapper:
                openedWrapper = true
                decisionHandler(.allow)
            case (false, "about:srcdoc") where documentFrame == nil:
                documentFrame = target
                decisionHandler(.allow)
            default:
                refusedNavigations.append(url)
                decisionHandler(.cancel)
            }
        }

        func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
            guard !invalidated, let initialNavigation, navigation === initialNavigation else { return }
            committed = true
            updateHeightRelay(in: webView)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            guard !invalidated, let initialNavigation, navigation === initialNavigation else { return }
            updateHeightRelay(in: webView)
            self.initialNavigation = nil
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            stop()
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            handleFailure(navigation, error: error)
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            handleFailure(navigation, error: error)
        }

        private func handleFailure(_ navigation: WKNavigation?, error: Error?) {
            if (error as? WKError)?.code == .webContentProcessTerminated ||
                (navigation != nil && navigation === initialNavigation && (error as? URLError)?.code != .cancelled) {
                stop()
            }
        }

        // MARK: WKUIDelegate

        /// `window.open` and `target="_blank"` open nothing.
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            refusedNavigations.append(action.request.url?.absoluteString ?? "")
            return nil
        }

        // MARK: WKScriptMessageHandler

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard !invalidated, message.webView === webView, message.world == .defaultClient, message.frameInfo.isMainFrame,
                  let report = message.body as? [Double], report.count == 2,
                  let height = report.last, height.isFinite else { return }
            lastHeight = height
            guard let activeRevision, report.first == Double(activeRevision) else { return }
            onHeight(height)
        }
    }
}

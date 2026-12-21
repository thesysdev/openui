// Link: upstream's lib/Link over components/Link. A tap on an absolute http(s) URL
// (shared/url.ts, WebURL.swift) goes through the environment's `openURL`, which the
// runtime delivers to the app's `.onOpenUIAction` as `.openURL`: the app opens it.
// Anything else draws the text alone. It takes the type and ink of the paragraph it sits in.
import OpenUI
import SwiftUI

/// Opens an http(s) URL in a new tab.
@OpenUIName("Link")
@OpenUIComponent
struct OIULink: View {
    var text: String
    var url: String

    var body: some View {
        TextLeaf(props: TextLeafProps(kind: .link, text: text, url: url))
    }
}

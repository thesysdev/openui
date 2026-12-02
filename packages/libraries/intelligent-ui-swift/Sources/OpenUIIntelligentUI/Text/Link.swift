// Link: upstream's lib/Link over components/Link. An absolute http(s) URL
// (shared/url.ts, WebURL.swift) opens through the environment's `openURL`;
// anything else draws the text alone. It takes the type and ink of the
// paragraph it sits in.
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

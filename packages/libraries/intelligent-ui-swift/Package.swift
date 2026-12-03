// swift-tools-version:6.2
// The Intelligent UI component library for SwiftUI: upstream's @openuidev/intelligent-ui-library
// (packages/libraries/intelligent-ui) as the model sees it, drawn natively on the OpenUI runtime
// in ../../swift-lang. Upstream's components less YouTube and HtmlView (50) in the same six groups
// with root `Col`, the same props in the same order, the same descriptions and the same 59
// @functions, so the spec and the lang-core prompt equal upstream's with those two taken out
// (Tests/OpenUIIntelligentUITests checks both; README, Differences from upstream).
//
// Products:
// - OpenUIIntelligentUI: `IntelligentUI.library`, its components, functions and theme.
//
// The components are written with the typed API (`@OpenUIComponent`), so this package links the
// `OpenUI` product with its macro plugin.
import Foundation
import PackageDescription

// `OIU_STRICT=1 swift build --build-tests` fails on any compiler warning in this package's own
// targets (`scripts/check.sh` runs it). Off by default, so a newer compiler's new warnings do not
// break an app that depends on the library.
let strict: [SwiftSetting] = ProcessInfo.processInfo.environment["OIU_STRICT"] == nil ? [] : [.treatAllWarnings(as: .error)]

let package = Package(
    name: "intelligent-ui-swift",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "OpenUIIntelligentUI", targets: ["OpenUIIntelligentUI"]),
    ],
    dependencies: [
        .package(path: "../../swift-lang"),
    ],
    targets: [
        .target(name: "OpenUIIntelligentUI", dependencies: [.product(name: "OpenUI", package: "swift-lang"),
                                                          .product(name: "OpenUILang", package: "swift-lang")],
                // The Lucide icon catalog Icon and Badge draw (THIRD_PARTY.md).
                resources: [.copy("Lucide")], swiftSettings: strict),
        .testTarget(name: "OpenUIIntelligentUITests", dependencies: ["OpenUIIntelligentUI", .product(name: "OpenUI", package: "swift-lang"),
                                                                 .product(name: "OpenUILang", package: "swift-lang")],
                    resources: [.copy("Fixtures")], swiftSettings: strict),
    ]
)

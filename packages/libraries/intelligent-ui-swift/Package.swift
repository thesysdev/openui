// swift-tools-version:6.4
// The Intelligent UI component library for SwiftUI: @openuidev/intelligent-ui-library
// (packages/libraries/intelligent-ui) as the model sees it, drawn natively on the OpenUI runtime
// in ../../swift-lang. See README.md.
//
// Products:
// - OpenUIIntelligentUI: `IntelligentUI.widgetLibrary` and shared components, functions and theme.
// - OpenUIIntelligentUIApp: `IntelligentUI.library`, its components, functions and theme.
//
// The components are written with the typed API (`@OpenUIComponent`), so this package links the
// `OpenUI` product with its macro plugin.
import Foundation
import PackageDescription

// `OIU_STRICT=1 swift build --build-tests` fails on any compiler warning in this package's own
// targets (`scripts/check.sh` runs it). Off by default, so a newer compiler's new warnings do not
// break an app that depends on the library.
let strict: [SwiftSetting] = ProcessInfo.processInfo.environment["OIU_STRICT"] == nil ? [] : [.treatAllWarnings(as: .error)]

let intelligentUIAppFiles = [
    "Inputs/Form.swift", "Inputs/Input.swift", "Inputs/TextArea.swift", "Inputs/Select.swift",
    "Inputs/DatePicker.swift", "Inputs/Slider.swift", "Inputs/Timer.swift", "Play/Flashcard.swift",
    "Play/Celebration.swift", "IntelligentUILibrary.swift", "OpenUIIntelligentUIAppExports.swift",
]

let package = Package(
    name: "intelligent-ui-swift",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "OpenUIIntelligentUI", targets: ["OpenUIIntelligentUI"]),
        .library(name: "OpenUIIntelligentUIApp", targets: ["OpenUIIntelligentUIApp"]),
    ],
    dependencies: [
        .package(path: "../../swift-lang"),
    ],
    targets: [
        .target(name: "OpenUIIntelligentUI", dependencies: [.product(name: "OpenUI", package: "swift-lang"),
                                                          .product(name: "OpenUILang", package: "swift-lang")],
                exclude: intelligentUIAppFiles,
                // The Lucide icon catalog Icon and Badge draw, with its licence (Lucide/LICENSE.txt).
                resources: [.copy("Lucide")], swiftSettings: strict),
        .target(name: "OpenUIIntelligentUIApp", dependencies: [
                    "OpenUIIntelligentUI", .product(name: "OpenUIApp", package: "swift-lang"),
                    .product(name: "OpenUI", package: "swift-lang"),
                ], path: "Sources/OpenUIIntelligentUI", sources: intelligentUIAppFiles, swiftSettings: strict),
        .testTarget(name: "OpenUIIntelligentUITests", dependencies: [
                    "OpenUIIntelligentUI", "OpenUIIntelligentUIApp",
                    .product(name: "OpenUI", package: "swift-lang"),
                    .product(name: "OpenUIApp", package: "swift-lang"),
                    .product(name: "OpenUILang", package: "swift-lang"),
                ],
                    resources: [.copy("Fixtures")], swiftSettings: strict),
    ]
)

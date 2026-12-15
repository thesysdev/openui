// swift-tools-version:6.4
import Foundation
import PackageDescription

let lang = "swift-lang"
let intelligentUI = "libraries/intelligent-ui-swift"

let strict: [SwiftSetting] = ProcessInfo.processInfo.environment["OIU_STRICT"] == nil ? [] : [.treatAllWarnings(as: .error)]
let isolation: [SwiftSetting] = [.defaultIsolation(MainActor.self), .enableUpcomingFeature("InferIsolatedConformances"),
                                 .enableUpcomingFeature("MemberImportVisibility")]

let openUIAppFiles = [
    "API/OpenUIView.swift", "API/OpenUISetup.swift", "API/Typed/TypedActionHandlers.swift",
    "API/Typed/TypedToolHandlers.swift", "API/OpenUIAppExports.swift",
]
let intelligentUIAppFiles = [
    "Inputs/Form.swift", "Inputs/Input.swift", "Inputs/TextArea.swift", "Inputs/Select.swift",
    "Inputs/DatePicker.swift", "Inputs/Slider.swift", "Inputs/Timer.swift", "Play/Flashcard.swift",
    "Play/Celebration.swift", "IntelligentUILibrary.swift", "OpenUIIntelligentUIAppExports.swift",
]

let package = Package(
    name: "openui-app",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "OpenUIApp", targets: ["OpenUIApp"]),
        .library(name: "OpenUIIntelligentUIApp", targets: ["OpenUIIntelligentUIApp"]),
    ],
    dependencies: [.package(name: "openui", path: "..")],
    targets: [
        .target(name: "OpenUIApp", dependencies: [.product(name: "OpenUI", package: "openui")],
                path: "\(lang)/Sources/OpenUI", sources: openUIAppFiles),
        .testTarget(name: "OpenUIAppTests", dependencies: ["OpenUIApp", .product(name: "OpenUI", package: "openui")],
                    path: "\(lang)/Tests/OpenUITests",
                    exclude: ["RootManifestTests.swift"] + ["LibrarySpecTests.swift", "QueryErrorsTests.swift", "StateUnwrapParityTests.swift"]),
        .testTarget(name: "DefaultIsolationAppTests", dependencies: ["OpenUIApp"],
                    path: "\(lang)/Tests/DefaultIsolationTests", exclude: ["DefaultIsolationTests.swift"],
                    swiftSettings: isolation),
        .target(name: "OpenUIIntelligentUIApp", dependencies: [
            "OpenUIApp", .product(name: "OpenUI", package: "openui"),
            .product(name: "OpenUIIntelligentUI", package: "openui"),
        ], path: "\(intelligentUI)/Sources/OpenUIIntelligentUI", sources: intelligentUIAppFiles, swiftSettings: strict),
        .testTarget(name: "OpenUIIntelligentUITests", dependencies: [
            "OpenUIIntelligentUIApp", "OpenUIApp", .product(name: "OpenUI", package: "openui"),
            .product(name: "OpenUIIntelligentUI", package: "openui"), .product(name: "OpenUILang", package: "openui"),
        ], path: "\(intelligentUI)/Tests/OpenUIIntelligentUITests", exclude: ["SourceRulesTests.swift"],
           resources: [.copy("Fixtures")], swiftSettings: strict),
    ]
)

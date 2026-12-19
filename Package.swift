// swift-tools-version:6.4
// OpenUI for Swift, installable by URL: SwiftPM reads a package from the root of a repository, so
// this manifest exposes the products of packages/swift-lang and of the Swift component libraries
// (packages/libraries/intelligent-ui-swift) with targets that point at their sources. Those packages
// keep their own manifests for local development and tests; this one has no tests. Keep the products
// and targets here equal to theirs (packages/swift-lang/Tests/OpenUITests/RootManifestTests.swift
// checks the product lists).
//
//   .package(url: "https://github.com/thesysdev/openui", from: "1.3.0")
//   .product(name: "OpenUI", package: "openui")
//   .product(name: "OpenUIIntelligentUI", package: "openui")
import Foundation
import CompilerPluginSupport
import PackageDescription

let lang = "packages/swift-lang"
let intelligentUI = "packages/libraries/intelligent-ui-swift"

let strict: [SwiftSetting] = ProcessInfo.processInfo.environment["OIU_STRICT"] == nil ? [] : [.treatAllWarnings(as: .error)]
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
    name: "openui",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        // packages/swift-lang
        .library(name: "OpenUILang", targets: ["OpenUILang"]),
        .library(name: "OpenUI", targets: ["OpenUI"]),
        .library(name: "OpenUIApp", targets: ["OpenUIApp"]),
        // packages/libraries/intelligent-ui-swift
        .library(name: "OpenUIIntelligentUI", targets: ["OpenUIIntelligentUI"]),
        .library(name: "OpenUIIntelligentUIApp", targets: ["OpenUIIntelligentUIApp"]),
    ],
    dependencies: [
        .package(url: "https://github.com/swiftlang/swift-syntax.git", "604.0.0"..<"700.0.0"),
    ],
    targets: [
        // packages/swift-lang
        .target(name: "OpenUILang", path: "\(lang)/Sources/OpenUILang", swiftSettings: [.swiftLanguageMode(.v5)]),
        .macro(name: "OpenUIMacros", dependencies: [
            .product(name: "SwiftSyntax", package: "swift-syntax"),
            .product(name: "SwiftSyntaxMacros", package: "swift-syntax"),
            .product(name: "SwiftDiagnostics", package: "swift-syntax"),
            .product(name: "SwiftCompilerPlugin", package: "swift-syntax"),
        ], path: "\(lang)/Sources/OpenUIMacros"),
        .target(name: "OpenUI", dependencies: ["OpenUILang", "OpenUIMacros"], path: "\(lang)/Sources/OpenUI", exclude: openUIAppFiles),
        .target(name: "OpenUIApp", dependencies: ["OpenUI"],
                path: "\(lang)/Sources/OpenUI", sources: openUIAppFiles),
        // packages/libraries/intelligent-ui-swift
        .target(name: "OpenUIIntelligentUI", dependencies: ["OpenUI", "OpenUILang"],
                path: "\(intelligentUI)/Sources/OpenUIIntelligentUI",
                exclude: intelligentUIAppFiles, resources: [.copy("Lucide")], swiftSettings: strict),
        .target(name: "OpenUIIntelligentUIApp", dependencies: ["OpenUIIntelligentUI", "OpenUIApp", "OpenUI"],
                path: "\(intelligentUI)/Sources/OpenUIIntelligentUI", sources: intelligentUIAppFiles, swiftSettings: strict),
    ]
)

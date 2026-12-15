// swift-tools-version:6.4
import Foundation
import CompilerPluginSupport
import PackageDescription

let lang = "packages/swift-lang"
let intelligentUI = "packages/libraries/intelligent-ui-swift"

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
    name: "openui",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        // packages/swift-lang
        .library(name: "OpenUILang", targets: ["OpenUILang"]),
        .library(name: "OpenUI", targets: ["OpenUI"]),
        // packages/libraries/intelligent-ui-swift
        .library(name: "OpenUIIntelligentUI", targets: ["OpenUIIntelligentUI"]),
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
        // packages/libraries/intelligent-ui-swift
        .target(name: "OpenUIIntelligentUI", dependencies: ["OpenUI", "OpenUILang"],
                path: "\(intelligentUI)/Sources/OpenUIIntelligentUI",
                exclude: intelligentUIAppFiles, resources: [.copy("Lucide")], swiftSettings: strict),

        .testTarget(name: "OpenUILangTests", dependencies: ["OpenUILang"],
                    path: "\(lang)/Tests/OpenUILangTests", exclude: ["LangCore"]),
        .testTarget(name: "OpenUITests", dependencies: ["OpenUI"],
                    path: "\(lang)/Tests/OpenUITests", exclude: ["RootManifestTests.swift"],
                    sources: ["LibrarySpecTests.swift", "QueryErrorsTests.swift", "StateUnwrapParityTests.swift"]),
        .testTarget(name: "DefaultIsolationTests", dependencies: ["OpenUI"],
                    path: "\(lang)/Tests/DefaultIsolationTests", exclude: ["ImportVisibilityTests.swift"], swiftSettings: isolation),
        .testTarget(name: "SharedFixtureTests", dependencies: ["OpenUI"],
                    path: "\(lang)/Tests/SharedFixtureTests", resources: [.copy("Fixtures")]),
        .testTarget(name: "OpenUIMacrosTests", dependencies: [
            "OpenUIMacros",
            .product(name: "SwiftSyntaxMacrosTestSupport", package: "swift-syntax"),
        ], path: "\(lang)/Tests/OpenUIMacrosTests"),
        .testTarget(name: "IntelligentUISourceRules", path: "\(intelligentUI)/Tests/OpenUIIntelligentUITests",
                    sources: ["SourceRulesTests.swift"]),
    ]
)

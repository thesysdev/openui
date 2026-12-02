// swift-tools-version:6.2
// OpenUI for Swift, installable by URL: SwiftPM reads a package from the root of a repository, so
// this manifest exposes the products of packages/swift-lang and of the Swift component libraries
// (packages/libraries/intelligent-ui-swift) with targets that point at their sources. Those packages
// keep their own manifests for local development and tests; this one has no tests. Keep the products
// and targets here equal to theirs (packages/swift-lang/Tests/OpenUITests/RootManifestTests.swift
// checks the product lists).
//
//   .package(url: "https://github.com/thesysdev/openui", branch: "main")
//   .product(name: "OpenUI", package: "openui")
//   .product(name: "OpenUIIntelligentUI", package: "openui")
import CompilerPluginSupport
import PackageDescription

let lang = "packages/swift-lang"
let intelligentUI = "packages/libraries/intelligent-ui-swift"

let package = Package(
    name: "openui",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        // packages/swift-lang
        .library(name: "OpenUILang", targets: ["OpenUILang"]),
        .library(name: "OpenUI", targets: ["OpenUI", "OpenUIMacroSupport"]),
        .library(name: "OpenUIRuntime", targets: ["OpenUI"]),
        .plugin(name: "OpenUIExportSpec", targets: ["OpenUIExportSpec"]),
        // packages/libraries/intelligent-ui-swift
        .library(name: "OpenUIIntelligentUI", targets: ["OpenUIIntelligentUI"]),
    ],
    dependencies: [
        .package(url: "https://github.com/swiftlang/swift-syntax.git", "600.0.0"..<"700.0.0"),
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
        .target(name: "OpenUI", dependencies: ["OpenUILang"], path: "\(lang)/Sources/OpenUI"),
        .target(name: "OpenUIMacroSupport", dependencies: ["OpenUI", "OpenUIMacros"], path: "\(lang)/Sources/OpenUIMacroSupport"),
        .plugin(
            name: "OpenUIExportSpec",
            capability: .command(
                intent: .custom(verb: "openui-export-spec", description: "Write an OpenUI library's spec JSON (the input of the backend's prompt build)"),
                permissions: [.writeToPackageDirectory(reason: "Writes the spec JSON file named by --output")]
            ),
            path: "\(lang)/Plugins/OpenUIExportSpec"
        ),
        // packages/libraries/intelligent-ui-swift
        .target(name: "OpenUIIntelligentUI", dependencies: ["OpenUI", "OpenUIMacroSupport", "OpenUILang"],
                path: "\(intelligentUI)/Sources/OpenUIIntelligentUI",
                resources: [.copy("Lucide")]),
    ]
)

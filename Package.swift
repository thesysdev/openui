// swift-tools-version:6.2
// OpenUI for Swift, installable by URL: SwiftPM reads a package from the root of a repository, so
// this manifest exposes the products of packages/swift-lang with targets that point at its sources.
// That package keeps its own manifest for local development and tests; this one has no tests. Keep
// the products and targets here equal to its (packages/swift-lang/Tests/OpenUITests/RootManifestTests.swift
// checks the product lists).
//
//   .package(url: "https://github.com/thesysdev/openui", branch: "main")
//   .product(name: "OpenUI", package: "openui")
import CompilerPluginSupport
import PackageDescription

let lang = "packages/swift-lang"

let package = Package(
    name: "openui",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        // packages/swift-lang
        .library(name: "OpenUILang", targets: ["OpenUILang"]),
        .library(name: "OpenUI", targets: ["OpenUI", "OpenUIMacroSupport"]),
        .library(name: "OpenUIRuntime", targets: ["OpenUI"]),
        .plugin(name: "OpenUIExportSpec", targets: ["OpenUIExportSpec"]),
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
    ]
)

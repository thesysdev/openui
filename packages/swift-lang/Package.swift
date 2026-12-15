// swift-tools-version:6.4
// OpenUI for Swift: the OpenUI Lang parser (OpenUILang, a port of @openuidev/lang-core) and the
// SwiftUI runtime with its macros (OpenUI) and the live view (OpenUIApp). The repository's root
// Package.swift exposes the same products for installs by URL.
import CompilerPluginSupport
import PackageDescription

let openUIAppFiles = [
    "API/OpenUIView.swift", "API/OpenUISetup.swift", "API/Typed/TypedActionHandlers.swift",
    "API/Typed/TypedToolHandlers.swift", "API/OpenUIAppExports.swift",
]

let package = Package(
    name: "swift-lang",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "OpenUILang", targets: ["OpenUILang"]),
        .library(name: "OpenUI", targets: ["OpenUI"]),
        .library(name: "OpenUIApp", targets: ["OpenUIApp"]),
    ],
    dependencies: [
        .package(url: "https://github.com/swiftlang/swift-syntax.git", "604.0.0"..<"700.0.0"),
    ],
    targets: [
        .target(name: "OpenUILang", swiftSettings: [.swiftLanguageMode(.v5)]),
        .macro(name: "OpenUIMacros", dependencies: [
            .product(name: "SwiftSyntax", package: "swift-syntax"),
            .product(name: "SwiftSyntaxMacros", package: "swift-syntax"),
            .product(name: "SwiftDiagnostics", package: "swift-syntax"),
            .product(name: "SwiftCompilerPlugin", package: "swift-syntax"),
        ]),
        .target(name: "OpenUI", dependencies: ["OpenUILang", "OpenUIMacros"], exclude: openUIAppFiles),
        .target(name: "OpenUIApp", dependencies: ["OpenUI"],
                path: "Sources/OpenUI", sources: openUIAppFiles),
        // StreamingParityTests runs LangCore/streaming-reference.mjs (lang-core's streaming parser) with node.
        .testTarget(name: "OpenUILangTests", dependencies: ["OpenUILang"], exclude: ["LangCore"]),
        // Library and spec rules, forms, names and rendering on small test libraries.
        .testTarget(name: "OpenUITests", dependencies: ["OpenUI", "OpenUIApp"]),
        // The macros' expansions and the public API compile in a module with Xcode 26's defaults for
        // new app targets (main-actor default isolation, inferred isolated conformances, member import
        // visibility) importing OpenUI for shared APIs and OpenUIApp for the live view.
        .testTarget(name: "DefaultIsolationTests", dependencies: ["OpenUI", "OpenUIApp"],
                    swiftSettings: [.defaultIsolation(MainActor.self), .enableUpcomingFeature("InferIsolatedConformances"),
                                    .enableUpcomingFeature("MemberImportVisibility")]),
        // The cross-platform fixture: the library of Fixtures/reference.mjs (react-lang + zod) written
        // with the typed API; its spec and lang-core prompt must equal the reference's.
        .testTarget(name: "SharedFixtureTests", dependencies: ["OpenUI"],
                    resources: [.copy("Fixtures")]),
        // Expansion and diagnostics of the macros (golden tests).
        .testTarget(name: "OpenUIMacrosTests", dependencies: [
            "OpenUIMacros",
            .product(name: "SwiftSyntaxMacrosTestSupport", package: "swift-syntax"),
        ]),
    ]
)

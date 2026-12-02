// swift-tools-version:6.2
// OpenUI for Swift: the OpenUI Lang parser and the SwiftUI runtime.
//
// Products:
// - OpenUILang: the parser and headless runtime for OpenUI Lang (a file-for-file port of
//   @openuidev/lang-core). Foundation only, no dependencies.
// - OpenUI: the SwiftUI runtime (parses each partial reply, runs state, forms, actions and tool
//   queries, draws the components a library registers) with the `@OpenUIComponent`, `@OpenUIModel`,
//   `@OpenUIBinding`, `@OpenUIAction`, `@OpenUIFunction` and `@OpenUITool` macros. Apps link this one.
// - OpenUIRuntime: the same OpenUI module without the macro plugin, for component libraries written
//   with the builder API. They then build for any SDK, also under `xcodebuild -sdk iphonesimulator`
//   (which forces one SDK on every target, the macro plugin included).
// - OpenUIExportSpec: the `openui-export-spec` command plugin, which writes a library's spec JSON.
//
// The runtime ships no components: an app registers its own, or a component library's. The
// repository's root Package.swift exposes these products for installs by URL.
// OpenUIMacros is the compiler plugin behind the macros; it runs at build time only and is not
// linked into an app. SwiftPM and Xcode use Apple's prebuilt swift-syntax for the versions in the
// range below (README "Build cost").
import CompilerPluginSupport
import PackageDescription

let package = Package(
    name: "swift-lang",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "OpenUILang", targets: ["OpenUILang"]),
        .library(name: "OpenUI", targets: ["OpenUI", "OpenUIMacroSupport"]),
        .library(name: "OpenUIRuntime", targets: ["OpenUI"]),
        .plugin(name: "OpenUIExportSpec", targets: ["OpenUIExportSpec"]),
    ],
    dependencies: [
        .package(url: "https://github.com/swiftlang/swift-syntax.git", "600.0.0"..<"700.0.0"),
    ],
    targets: [
        .target(name: "OpenUILang", swiftSettings: [.swiftLanguageMode(.v5)]),
        .macro(name: "OpenUIMacros", dependencies: [
            .product(name: "SwiftSyntax", package: "swift-syntax"),
            .product(name: "SwiftSyntaxMacros", package: "swift-syntax"),
            .product(name: "SwiftDiagnostics", package: "swift-syntax"),
            .product(name: "SwiftCompilerPlugin", package: "swift-syntax"),
        ]),
        .target(name: "OpenUI", dependencies: ["OpenUILang"]),
        // The second target of the OpenUI product: it makes the build load the macro plugin for code
        // that links the product. The OpenUI target itself does not depend on the plugin.
        .target(name: "OpenUIMacroSupport", dependencies: ["OpenUI", "OpenUIMacros"]),
        .plugin(
            name: "OpenUIExportSpec",
            capability: .command(
                intent: .custom(verb: "openui-export-spec", description: "Write an OpenUI library's spec JSON (the input of the backend's prompt build)"),
                permissions: [.writeToPackageDirectory(reason: "Writes the spec JSON file named by --output")]
            )
        ),
        .testTarget(name: "OpenUILangTests", dependencies: ["OpenUILang"]),
        // Library and spec rules, forms, names and rendering on small test libraries.
        .testTarget(name: "OpenUITests", dependencies: ["OpenUI", "OpenUIMacroSupport"]),
        // The macros' expansions compile in a module with Xcode 26's defaults for new app targets
        // (main-actor default isolation, inferred isolated conformances).
        .testTarget(name: "DefaultIsolationTests", dependencies: ["OpenUI", "OpenUIMacroSupport"],
                    swiftSettings: [.defaultIsolation(MainActor.self), .enableUpcomingFeature("InferIsolatedConformances")]),
        // The cross-platform fixture: the library of Fixtures/reference.mjs (react-lang + zod) written
        // with the typed API; its spec and lang-core prompt must equal the reference's.
        .testTarget(name: "SharedFixtureTests", dependencies: ["OpenUI", "OpenUIMacroSupport"],
                    resources: [.copy("Fixtures")]),
        // Expansion and diagnostics of the macros (golden tests).
        .testTarget(name: "OpenUIMacrosTests", dependencies: [
            "OpenUIMacros",
            .product(name: "SwiftSyntaxMacrosTestSupport", package: "swift-syntax"),
        ]),
    ]
)

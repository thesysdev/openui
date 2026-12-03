// swift-tools-version:6.2
// The SwiftUI chat example: ChatSample is the app, ExportSpec prints the library's spec for the
// backend's prompt. Depends on the packages in this repository by path; an app outside it installs
// them by URL (packages/libraries/intelligent-ui-swift/README.md, "Install").
import PackageDescription

let package = Package(
    name: "swiftui-chat",
    platforms: [.iOS(.v17), .macOS(.v14)],
    dependencies: [
        .package(path: "../../../../packages/swift-lang"),                      // OpenUI
        .package(path: "../../../../packages/libraries/intelligent-ui-swift"),  // OpenUIIntelligentUI
    ],
    targets: [
        .executableTarget(name: "ChatSample", dependencies: [
            .product(name: "OpenUI", package: "swift-lang"),
            .product(name: "OpenUIIntelligentUI", package: "intelligent-ui-swift"),
        ]),
        .executableTarget(name: "ExportSpec", dependencies: [
            .product(name: "OpenUI", package: "swift-lang"),
            .product(name: "OpenUIIntelligentUI", package: "intelligent-ui-swift"),
        ]),
    ]
)

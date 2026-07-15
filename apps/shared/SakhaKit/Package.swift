// swift-tools-version: 6.2

import PackageDescription

let package = Package(
    name: "SakhaKit",
    platforms: [
        .iOS(.v18),
        .macOS(.v15),
    ],
    products: [
        .library(name: "SakhaProtocol", targets: ["SakhaProtocol"]),
        .library(name: "SakhaKit", targets: ["SakhaKit"]),
        .library(name: "SakhaChatUI", targets: ["SakhaChatUI"]),
    ],
    traits: [
        .trait(name: "Talk", description: "ElevenLabs cloud TTS / talk support"),
        .default(enabledTraits: ["Talk"]),
    ],
    dependencies: [
        .package(url: "https://github.com/steipete/ElevenLabsKit", exact: "0.1.1"),
    ],
    targets: [
        .target(
            name: "SakhaProtocol",
            path: "Sources/SakhaProtocol",
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .target(
            name: "SakhaKit",
            dependencies: [
                "SakhaProtocol",
                .product(name: "ElevenLabsKit", package: "ElevenLabsKit", condition: .when(traits: ["Talk"])),
            ],
            path: "Sources/SakhaKit",
            resources: [
                .process("Resources"),
            ],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .target(
            name: "SakhaChatUI",
            dependencies: [
                "SakhaKit",
            ],
            path: "Sources/SakhaChatUI",
            // Xcode-canvas-only #Preview blocks: the PreviewsMacros plugin they need is not
            // present under plain `swift build` (Command Line Tools without full Xcode), so this
            // file fails to compile there even though it has no effect on the shipped app.
            exclude: ["ChatView+Previews.swift"],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .testTarget(
            name: "SakhaKitTests",
            dependencies: ["SakhaKit", "SakhaChatUI"],
            path: "Tests/SakhaKitTests",
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
                .enableExperimentalFeature("SwiftTesting"),
            ]),
    ])

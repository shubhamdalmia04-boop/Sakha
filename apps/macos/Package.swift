// swift-tools-version: 6.2
// Package manifest for the Sakha macOS companion (menu bar app + IPC library).

import PackageDescription

let package = Package(
    name: "Sakha",
    platforms: [
        .macOS(.v15),
    ],
    products: [
        .library(name: "SakhaIPC", targets: ["SakhaIPC"]),
        .library(name: "SakhaDiscovery", targets: ["SakhaDiscovery"]),
        .executable(name: "Sakha", targets: ["Sakha"]),
        .executable(name: "sakha-mac", targets: ["SakhaMacCLI"]),
    ],
    dependencies: [
        .package(url: "https://github.com/orchetect/MenuBarExtraAccess", exact: "1.3.0"),
        .package(url: "https://github.com/swiftlang/swift-subprocess.git", from: "0.4.0"),
        .package(url: "https://github.com/apple/swift-log.git", from: "1.10.1"),
        .package(url: "https://github.com/sparkle-project/Sparkle", from: "2.9.0"),
        .package(url: "https://github.com/steipete/Peekaboo.git", exact: "3.9.0"),
        .package(url: "https://github.com/pointfreeco/swift-concurrency-extras", from: "1.3.1"),
        .package(path: "../shared/SakhaKit"),
        .package(path: "../swabble"),
    ],
    targets: [
        .target(
            name: "SakhaIPC",
            dependencies: [],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .target(
            name: "SakhaDiscovery",
            dependencies: [
                .product(name: "SakhaKit", package: "SakhaKit"),
            ],
            path: "Sources/SakhaDiscovery",
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .executableTarget(
            name: "Sakha",
            dependencies: [
                "SakhaIPC",
                "SakhaDiscovery",
                .product(name: "SakhaKit", package: "SakhaKit"),
                .product(name: "SakhaChatUI", package: "SakhaKit"),
                .product(name: "SakhaProtocol", package: "SakhaKit"),
                .product(name: "SwabbleKit", package: "swabble"),
                .product(name: "MenuBarExtraAccess", package: "MenuBarExtraAccess"),
                .product(name: "Subprocess", package: "swift-subprocess"),
                .product(name: "Logging", package: "swift-log"),
                .product(name: "Sparkle", package: "Sparkle"),
                .product(name: "PeekabooBridge", package: "Peekaboo"),
                .product(name: "PeekabooAutomationKit", package: "Peekaboo"),
                .product(name: "ConcurrencyExtras", package: "swift-concurrency-extras"),
            ],
            exclude: [
                "Resources/Info.plist",
                "Resources/Localizable.xcstrings",
            ],
            resources: [
                .copy("Resources/Sakha.icns"),
                .copy("Resources/DeviceModels"),
            ],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .executableTarget(
            name: "SakhaMacCLI",
            dependencies: [
                "SakhaDiscovery",
                .product(name: "SakhaKit", package: "SakhaKit"),
                .product(name: "SakhaProtocol", package: "SakhaKit"),
            ],
            path: "Sources/SakhaMacCLI",
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
            ]),
        .testTarget(
            name: "SakhaIPCTests",
            dependencies: [
                "SakhaIPC",
                "Sakha",
                "SakhaMacCLI",
                "SakhaDiscovery",
                .product(name: "SakhaProtocol", package: "SakhaKit"),
                .product(name: "SwabbleKit", package: "swabble"),
            ],
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency"),
                .enableExperimentalFeature("SwiftTesting"),
            ]),
    ])

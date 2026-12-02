// swift-tools-version: 6.0
import PackageDescription
let package = Package(
    name: "HydraSwift",
    platforms: [.macOS(.v15)],
    products: [.executable(name: "HydraSwift", targets: ["HydraSwift"])],
    targets: [
        .target(name: "HydraCore", path: "macos/Sources/HydraCore"),
        .executableTarget(name: "HydraSwift", dependencies: ["HydraCore"], path: "macos/Sources/HydraSwift"),
        .testTarget(name: "HydraCoreTests", dependencies: ["HydraCore"], path: "macos/Tests/HydraCoreTests")
    ],
    swiftLanguageModes: [.v5]
)

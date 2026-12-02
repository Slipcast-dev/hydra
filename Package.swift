// swift-tools-version: 6.0
import PackageDescription
let package = Package(
    name: "HydraSwift",
    platforms: [.macOS(.v15)],
    products: [.executable(name: "HydraSwift", targets: ["HydraSwift"])],
    targets: [
        .binaryTarget(name: "Sparkle", url: "https://github.com/sparkle-project/Sparkle/releases/download/2.10.1/Sparkle-for-Swift-Package-Manager.zip", checksum: "4c2e48a3e50ebcc2c88a58a4c7264a1a99c3c31857ce754357afb9cdb323022a"),
        .target(name: "HydraCore", path: "macos/Sources/HydraCore"),
        .executableTarget(name: "HydraSwift", dependencies: ["HydraCore", "Sparkle"], path: "macos/Sources/HydraSwift"),
        .testTarget(name: "HydraCoreTests", dependencies: ["HydraCore"], path: "macos/Tests/HydraCoreTests")
    ],
    swiftLanguageModes: [.v5]
)

// swift-tools-version: 6.0
import PackageDescription
let package = Package(
    name: "HydraSwift",
    platforms: [.macOS(.v15)],
    products: [.executable(name: "HydraSwift", targets: ["HydraSwift"])],
    targets: [
        .target(name: "HydraCore"),
        .executableTarget(name: "HydraSwift", dependencies: ["HydraCore"]),
        .testTarget(name: "HydraCoreTests", dependencies: ["HydraCore"])
    ],
    swiftLanguageModes: [.v5]
)

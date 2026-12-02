import AppKit
import SwiftUI
import HydraCore

@main struct HydraApp: App {
    @State private var model = HydraModel()

    var body: some Scene {
        Window("HYDRA", id: "hydra-original-layout") {
            ContentView(model: model)
                .preferredColorScheme(model.colorScheme)
                .task { model.checkForUpdatesOnLaunch(); model.refreshClipboard() }
                .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
                    if model.screen == .input { model.refreshClipboard() }
                }
                .onDisappear { model.cancel() }
        }
        .defaultSize(width: 540, height: 640)
        .windowStyle(.hiddenTitleBar)
    }
}

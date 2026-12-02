import AppKit
import SwiftUI
import HydraCore

@main struct HydraApp: App {
    @State private var model = HydraModel()
    @State private var appUpdates = AppUpdates()

    var body: some Scene {
        Window("HYDRA", id: "hydra-original-layout") {
            ContentView(model: model)
                .preferredColorScheme(model.colorScheme)
                .task { appUpdates.start(model: model); model.checkForUpdatesOnLaunch(); model.refreshClipboard() }
                .onChange(of: model.isBusy) { _, _ in appUpdates.activityChanged() }
                .onChange(of: model.toolUpdateInFlight) { _, _ in appUpdates.activityChanged() }
                .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
                    if model.screen == .input { model.refreshClipboard() }
                }
                .onDisappear { model.cancel() }
        }
        .defaultSize(width: 540, height: 640)
        .windowStyle(.hiddenTitleBar)
    }
}

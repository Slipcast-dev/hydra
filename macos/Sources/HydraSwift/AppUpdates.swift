import AppKit
import Foundation
import Sparkle

@MainActor final class AppUpdates: NSObject, SPUUpdaterDelegate {
    private var controller: SPUStandardUpdaterController?
    private weak var model: HydraModel?
    private var pending: (() -> Void)?
    private var installAfterIdle: Task<Void, Never>?
    private var didStart = false

    func start(model: HydraModel) {
        guard !didStart else { return }
        didStart = true
        self.model = model
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "SUFeedURL") as? String,
              let feed = URL(string: raw), feed.scheme == "https", feed.host == "github.com",
              feed.user == nil, feed.password == nil, feed.query == nil, feed.fragment == nil,
              feed.path.lowercased() == "/slipcast-dev/hydra/releases/latest/download/hydra-swift-appcast.xml",
              let key = Bundle.main.object(forInfoDictionaryKey: "SUPublicEDKey") as? String,
              Data(base64Encoded: key)?.count == 32 else { return }
        let controller = SPUStandardUpdaterController(startingUpdater: true, updaterDelegate: self, userDriverDelegate: nil)
        self.controller = controller
        if controller.updater.automaticallyChecksForUpdates && !controller.updater.sessionInProgress {
            controller.updater.checkForUpdatesInBackground()
        }
    }

    func updater(_ updater: SPUUpdater, willInstallUpdateOnQuit item: SUAppcastItem,
                 immediateInstallationBlock immediateInstallHandler: @escaping () -> Void) -> Bool {
        pending = immediateInstallHandler
        activityChanged()
        return true
    }

    func activityChanged() {
        installAfterIdle?.cancel()
        installAfterIdle = nil
        guard pending != nil, let model, !model.isBusy, !model.toolUpdateInFlight else { return }
        installAfterIdle = Task { [weak self] in
            try? await Task.sleep(for: .seconds(2))
            guard !Task.isCancelled, let self, let model = self.model,
                  !model.isBusy, !model.toolUpdateInFlight, let install = self.pending else { return }
            self.pending = nil
            model.appUpdateInstalling = true
            install()
        }
    }
}

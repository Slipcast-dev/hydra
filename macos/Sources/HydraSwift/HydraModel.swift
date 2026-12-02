import AppKit
import Observation
import SwiftUI
import HydraCore

@MainActor @Observable final class HydraModel {
    enum Screen: Equatable { case input, probing, picking, downloading, done, error }
    var input = "" { didSet { if screen == .input { error = nil } } }
    var inputClipboard: String?
    private(set) var screen = Screen.input
    private(set) var updateBanner: String?
    private(set) var updateBusy = false
    private var lastSubmitted = ""
    var settings = Preferences.load()
    var settingsNote: String?
    private(set) var video: Video?
    private(set) var choices: [Choice] = []
    var selection: String?
    private(set) var status = ""
    private(set) var detail = ""
    private(set) var progress: Double?
    private(set) var error: String?
    private(set) var lastFile: URL?
    private(set) var isBusy = false
    private(set) var toolUpdateInFlight = false
    var appUpdateInstalling = false
    private var analyzedURL: URL?
    private var analysis: Analysis?
    private var checkedUpdates = false
    @ObservationIgnored private var toolChecks: [ToolUpdates.Kind: Task<Bool, Never>] = [:]
    @ObservationIgnored private var toolActivity: [ToolUpdates.Kind: (message: String, downloading: Bool)] = [:]
    @ObservationIgnored private var failedTools: Set<ToolUpdates.Kind> = []
    @ObservationIgnored private var appActivity: (message: String, downloading: Bool)?
    @ObservationIgnored private var installerReady = false
    private var lastAttempt: Operation?
    private enum Operation { case analyze, download }
    private var active: Task<Void, Never>?
    private var operationID: UUID?

    var colorScheme: ColorScheme? {
        switch settings.themeMode { case .auto: return nil; case .light: return .light; case .dark: return .dark }
    }
    var canDownload: Bool {
        !isBusy && !appUpdateInstalling && analyzedURL == Downloader.validURL(input) && choices.contains(where: { $0.id == selection })
    }

    func refreshClipboard() {
        if let str = NSPasteboard.general.string(forType: .string), Downloader.validURL(str) != nil {
            inputClipboard = str.trimmingCharacters(in: .whitespacesAndNewlines)
        } else { inputClipboard = nil }
    }

    func cycleTheme() {
        switch settings.themeMode {
        case .auto: setTheme(.light)
        case .light: setTheme(.dark)
        case .dark: setTheme(.auto)
        }
    }

    func moveSelection(_ delta: Int) {
        guard screen == .picking, !choices.isEmpty else { return }
        let old = choices.firstIndex { $0.id == selection } ?? 0
        selection = choices[max(0, min(choices.count - 1, old + delta))].id
    }

    func back() {
        if isBusy && (screen == .probing || screen == .downloading) { cancel(); return }
        if screen != .input { reset() }
    }

    var downloadTitle: String {
        guard let video, let choice = choices.first(where: { $0.id == selection }) else { return "" }
        return video.title + " · " + choice.label
    }

    func paste() {
        if let value = NSPasteboard.general.string(forType: .string), Downloader.validURL(value) != nil {
            input = value.trimmingCharacters(in: .whitespacesAndNewlines)
        } else { error = "В буфере обмена нет подходящей ссылки." }
    }

    func analyze() {
        guard !isBusy, !appUpdateInstalling else { return }
        guard let url = Downloader.validURL(input) else { error = "Это не похоже на ссылку — вставьте полный URL (https://...)"; return }
        input = url.absoluteString
        lastSubmitted = input
        screen = .probing
        lastAttempt = .analyze
        analyzedURL = nil; analysis = nil; video = nil; choices = []; selection = nil; lastFile = nil
        begin(status: "получение данных о видео…") { [self] _ in
            let info: Analysis
            if upstreamScript != nil {
                let tool = try await resolveUpstreamTool(.ytDlp)
                info = try await Downloader.probe(url, using: tool)
            } else {
                info = try await Downloader.installed().probe(url)
            }
            try Task.checkCancellation()
            analyzedURL = url
            analysis = info
            video = info.video
            choices = Downloader.choices(for: info.video)
            selection = choices.first?.id
            screen = .picking
        }
    }

    func download() {
        guard canDownload, let url = analyzedURL, let option = choices.first(where: { $0.id == selection }) else { return }
        screen = .downloading
        lastAttempt = .download
        let dir = URL(fileURLWithPath: settings.outDir, isDirectory: true)
        lastFile = nil
        begin(status: "запуск загрузки…") { [self] id in
            let downloader = try await preparedDownloader()
            let file = try await downloader.download(url, analysis: analysis, choice: option, destination: dir) { [weak self] event in
                Task { @MainActor [weak self] in
                    guard let self, self.operationID == id, self.isBusy else { return }
                    self.show(event)
                }
            }
            lastFile = file
            settings.add(url)
            persist()
            screen = .done
            status = "Файл сохранён."
            detail = file.lastPathComponent
        }
    }

    private func begin(status: String, operation: @escaping @MainActor (UUID) async throws -> Void) {
        let id = UUID()
        operationID = id; isBusy = true; error = nil; progress = nil; detail = ""; self.status = status
        active = Task { [weak self] in
            guard let self else { return }
            defer {
                self.isBusy = false; self.active = nil; self.operationID = nil; self.progress = nil
            }
            do { try await operation(id) }
            catch is CancellationError { self.reset(keepingInput: true, force: true) }
            catch { self.status = ""; self.detail = ""; self.error = error.localizedDescription; self.screen = .error }
        }
    }

    private func show(_ event: DownloadEvent) {
        guard active?.isCancelled != true else { return }
        switch event {
        case .processing:
            status = "обработка и сборка файла…"; progress = 1; detail = ""
        case .progress(let bytes, let total, let speed, let seconds):
            status = "загрузка…"
            progress = total.map { min(1, bytes / $0) }
            func displayBytes(_ value: Double) -> String {
                ByteCountFormatter.string(fromByteCount: Int64(max(0, min(value, 1e17))), countStyle: .file)
            }
            var parts: [String] = total == nil ? [displayBytes(bytes)] : []
            if let speed { parts.append(displayBytes(speed) + "/с") }
            if let seconds, total != nil { parts.append("осталось \(Int(min(seconds.rounded(), 1e7))) с") }
            detail = parts.joined(separator: " · ")
        }
    }

    func retry() {
        reset()
        input = lastSubmitted
    }

    func reset(keepingInput: Bool = false, force: Bool = false) {
        guard force || !isBusy else { return }
        screen = .input
        if !keepingInput { input = "" }
        video = nil; analysis = nil; analyzedURL = nil; choices = []; selection = nil
        error = nil; status = ""; detail = ""; lastFile = nil; lastAttempt = nil
        refreshClipboard()
    }

    func cancel() { if isBusy { status = "Отмена…"; active?.cancel() } }
    func setTheme(_ theme: Theme) { settings.themeMode = theme; persist() }
    func pickFolder() {
        let panel = NSOpenPanel()
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.canCreateDirectories = true
        panel.allowsMultipleSelection = false
        panel.directoryURL = URL(fileURLWithPath: settings.outDir)
        panel.begin { [weak self] result in
            guard result == .OK, let url = panel.url else { return }
            Task { @MainActor [weak self] in self?.settings.outDir = url.path; self?.persist() }
        }
    }

    func openFolder() {
        let url = URL(fileURLWithPath: settings.outDir, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
            if !NSWorkspace.shared.open(url) { error = "Не удалось открыть папку в Finder." }
        } catch { self.error = error.localizedDescription }
    }

    func reveal() {
        guard let file = lastFile else { return }
        if FileManager.default.fileExists(atPath: file.path) { NSWorkspace.shared.activateFileViewerSelecting([file]) }
        else { openFolder() }
    }

    func checkTools() {
        let names = [ToolUpdates.Kind.ytDlp, .ffmpeg]
        settingsNote = names.map { kind in
            let available = upstreamScript != nil ? upstreamTool(kind) != nil : Downloader.locateTool(kind.rawValue) != nil
            return "\(kind.rawValue): \(available ? "найден" : "не найден")"
        }.joined(separator: " · ")
    }

    private var upstreamScript: URL? {
        guard let url = Bundle.main.resourceURL?.appendingPathComponent("Tools/fetch-macos-tool.sh"),
              FileManager.default.isReadableFile(atPath: url.path) else { return nil }
        return url
    }

    private let upstreamFolder = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Library/Application Support/HYDRA Swift/UpstreamTools", isDirectory: true)

    private func upstreamTool(_ kind: ToolUpdates.Kind) -> URL? {
        let candidate = upstreamFolder.appendingPathComponent(kind.rawValue)
        let values = try? candidate.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
        return values?.isRegularFile == true && values?.isSymbolicLink != true &&
            FileManager.default.isExecutableFile(atPath: candidate.path) ? candidate : nil
    }

    var updatesConfigured: Bool { upstreamScript != nil }

    private let toolKinds: [ToolUpdates.Kind] = [.ytDlp, .ffmpeg]

    private func toolLabel(_ kind: ToolUpdates.Kind) -> String {
        kind == .ffmpeg ? "FFmpeg" : kind.rawValue
    }

    private func refreshUpdateFooter() {
        let activities = toolKinds.compactMap { toolActivity[$0] } + [appActivity].compactMap { $0 }
        let downloads = activities.filter(\.downloading)
        let visible = downloads.isEmpty ? activities : downloads
        updateBusy = !visible.isEmpty
        if updateBusy { updateBanner = visible.map(\.message).joined(separator: " · ") }
        else if !failedTools.isEmpty {
            updateBanner = "Не удалось проверить " + toolKinds.filter { failedTools.contains($0) }.map(toolLabel).joined(separator: " и ") + "."
        } else { updateBanner = installerReady ? "Обновление HYDRA в «Загрузки → HYDRA Updates»." : nil }
    }

    private func verifyTool(_ kind: ToolUpdates.Kind) -> Task<Bool, Never> {
        if let pending = toolChecks[kind] { return pending }
        let label = toolLabel(kind)
        failedTools.remove(kind)
        toolActivity[kind] = ("Проверяем " + label + "…", false)
        refreshUpdateFooter()
        toolUpdateInFlight = true
        let work = Task { [weak self] in
            guard let self else { return false }
            defer {
                self.toolChecks.removeValue(forKey: kind)
                self.toolActivity.removeValue(forKey: kind)
                self.toolUpdateInFlight = !self.toolChecks.isEmpty
                self.refreshUpdateFooter()
            }
            do {
                guard let script = self.upstreamScript else { return false }
                _ = try await ProcessRunner.run(URL(fileURLWithPath: "/bin/bash"),
                    [script.path, kind.rawValue, "arm64", self.upstreamFolder.path], timeout: 310) { [weak self] line in
                    Task { @MainActor [weak self] in
                        guard let self, self.toolChecks[kind] != nil else { return }
                        if line == "downloading" { self.toolActivity[kind] = ("Скачиваем " + label + "…", true) }
                        if line == "updating" { self.toolActivity[kind] = ("Обновляем " + label + "…", true) }
                        self.refreshUpdateFooter()
                    }
                }
                return true
            } catch {
                self.failedTools.insert(kind)
                return false
            }
        }
        toolChecks[kind] = work
        return work
    }

    private func resolveUpstreamTool(_ kind: ToolUpdates.Kind) async throws -> URL {
        if let present = upstreamTool(kind) { return present }
        status = "подготовка " + toolLabel(kind) + "…"
        _ = await verifyTool(kind).value
        try Task.checkCancellation()
        guard let present = upstreamTool(kind) else {
            throw HydraError.message("Не удалось загрузить " + toolLabel(kind) + ". Проверьте интернет и повторите попытку.")
        }
        return present
    }

    private func preparedDownloader() async throws -> Downloader {
        guard upstreamScript != nil else { return try Downloader.installed() }
        if upstreamTool(.ytDlp) == nil { _ = verifyTool(.ytDlp) }
        if upstreamTool(.ffmpeg) == nil { _ = verifyTool(.ffmpeg) }
        let yt = try await resolveUpstreamTool(.ytDlp)
        let ff = try await resolveUpstreamTool(.ffmpeg)
        return Downloader(ytDlp: yt, ffmpeg: ff)
    }

    func checkForUpdatesOnLaunch() {
        guard !checkedUpdates else { return }
        checkedUpdates = true
        if updatesConfigured { for kind in toolKinds { _ = verifyTool(kind) } }
        guard let installer = ToolUpdates.configuredInstaller(),
              let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
              let downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first else { return }
        appActivity = ("Проверяем обновление HYDRA…", false)
        refreshUpdateFooter()
        Task { [weak self] in
            guard let self else { return }
            defer { self.appActivity = nil; self.refreshUpdateFooter() }
            self.installerReady = (try? await installer.prefetchInstaller(current: version, downloads: downloads) { [weak self] in
                Task { @MainActor [weak self] in
                    guard let self, self.appActivity != nil else { return }
                    self.appActivity = ("Скачиваем обновление HYDRA…", true)
                    self.refreshUpdateFooter()
                }
            }) == true
        }
    }

    func updateTools() {
        guard !isBusy, updatesConfigured else { return }
        for kind in toolKinds { _ = verifyTool(kind) }
    }

    private func persist() {
        do { try settings.save(); settingsNote = nil }
        catch { settingsNote = "Не удалось сохранить настройки. \(error.localizedDescription)" }
    }
}

import Foundation

public enum Theme: String, Codable, CaseIterable, Sendable {
    case auto, light, dark
    public var title: String {
        switch self { case .auto: return "Системная"; case .light: return "Светлая"; case .dark: return "Тёмная" }
    }
}

public struct Preferences: Codable, Sendable {
    public var outDir: String
    public var themeMode: Theme
    public var history: [String]?
    public init(outDir: String, themeMode: Theme = .auto, history: [String] = []) {
        self.outDir = outDir; self.themeMode = themeMode; self.history = history
    }

    public static func load(home: URL = FileManager.default.homeDirectoryForCurrentUser) -> Self {
        let file = location(home: home)
        let decoder = JSONDecoder()
        if let data = try? Data(contentsOf: file), let settings = try? decoder.decode(Self.self, from: data),
           settings.outDir.hasPrefix("/") { return settings }
        let legacy = home.appendingPathComponent(".config/hydra", isDirectory: true)
        var settings = Preferences(outDir: home.appendingPathComponent("Downloads").path)
        if let data = try? Data(contentsOf: legacy.appendingPathComponent("settings.json")),
           let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
            if let path = object["outDir"] as? String, path.hasPrefix("/") { settings.outDir = path }
            if let theme = object["themeMode"] as? String, let mode = Theme(rawValue: theme) { settings.themeMode = mode }
        }
        if let data = try? Data(contentsOf: legacy.appendingPathComponent("history.json")),
           let history = try? decoder.decode([String].self, from: data) {
            settings.history = Array(history.lazy.filter { Downloader.validURL($0) != nil }.prefix(50))
        }
        return settings
    }

    public func save(home: URL = FileManager.default.homeDirectoryForCurrentUser) throws {
        let file = Self.location(home: home)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        try JSONEncoder().encode(self).write(to: file, options: .atomic)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
    }

    public mutating func add(_ url: URL) {
        let value = url.absoluteString
        history = Array(([value] + (history ?? []).filter { $0 != value }).prefix(50))
    }

    private static func location(home: URL) -> URL {
        home.appendingPathComponent("Library/Application Support/HYDRA Swift/preferences.json")
    }
}

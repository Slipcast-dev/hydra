import CryptoKit
import Foundation

public struct ToolUpdate: Codable, Sendable {
    let version: String
    let url: URL
    let sha256: String
}

public struct ToolUpdates: Sendable {
    private struct Envelope: Decodable { let payload: Data; let signature: Data }
    public let feed: URL
    public let publicKey: Data
    public enum Kind: String, Sendable {
        case ytDlp = "yt-dlp"
        case ffmpeg
        var versionArgs: [String] { self == .ffmpeg ? ["-version"] : ["--version"] }
        var asset: String { self == .ffmpeg ? "ffmpeg-macos-arm64" : rawValue }

        func detectVersion(_ data: Data) -> String? {
            let output = String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
            if self == .ytDlp { return ToolUpdates.version(output) == nil ? nil : output }
            let fields = output.split(whereSeparator: \.isWhitespace)
            guard fields.count >= 3, fields[0] == "ffmpeg", fields[1] == "version" else { return nil }
            let value = String(fields[2])
            return ToolUpdates.version(value) == nil ? nil : value
        }

        func accepts(_ url: URL) -> Bool {
            ToolUpdates.isGitHubReleaseAsset(url) &&
            url.path.lowercased().hasPrefix("/slipcast-dev/hydra/releases/download/") &&
            url.lastPathComponent == asset
        }
    }
    private let kind: Kind

    public init(feed: URL, publicKey: Data, kind: Kind = .ytDlp) {
        self.feed = feed; self.publicKey = publicKey; self.kind = kind
    }

    public static func configured(_ kind: Kind = .ytDlp) -> Self? {
        let setting = kind == .ffmpeg ? "HydraFFmpegUpdateURL" : "HydraToolUpdateURL"
        guard let text = Bundle.main.object(forInfoDictionaryKey: setting) as? String,
              let feed = Downloader.validURL(text), feed.scheme?.lowercased() == "https",
              let b64 = Bundle.main.object(forInfoDictionaryKey: "HydraToolUpdatePublicKey") as? String,
              let key = Data(base64Encoded: b64), key.count == 32,
              isGitHubReleaseAsset(feed) else { return nil }
        return Self(feed: feed, publicKey: key, kind: kind)
    }

    public static func managedTool(_ kind: Kind = .ytDlp, home: URL = FileManager.default.homeDirectoryForCurrentUser) -> URL {
        home.appendingPathComponent("Library/Application Support/HYDRA Swift/Tools", isDirectory: true).appendingPathComponent(kind.rawValue)
    }

    public static func installedManagedTool(_ kind: Kind) -> URL? {
        let url = managedTool(kind)
        let values = try? url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
        return values?.isRegularFile == true && values?.isSymbolicLink != true &&
            FileManager.default.isExecutableFile(atPath: url.path) ? url : nil
    }

    static func version(_ raw: String) -> [Int]? {
        let fields = raw.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: ".", omittingEmptySubsequences: false)
        guard (3...4).contains(fields.count) else { return nil }
        let numbers = fields.compactMap { field -> Int? in
            guard (1...4).contains(field.count), field.utf8.allSatisfy({ (48...57).contains($0) }) else { return nil }
            return Int(field)
        }
        return fields.count == numbers.count ? numbers : nil
    }

    static func isGitHubReleaseAsset(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "https", url.host?.lowercased() == "github.com", url.port == nil,
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil else { return false }
        return url.path.range(of: #"^/slipcast-dev/hydra/releases/(latest/download|download/[A-Za-z0-9._-]+)/[A-Za-z0-9._-]+$"#,
                              options: [.regularExpression, .caseInsensitive]) != nil
    }

    private static func sameTransport(_ url: URL, host: String) -> Bool {
        guard url.scheme?.lowercased() == "https", let current = url.host?.lowercased(), url.port == nil,
              url.user == nil, url.password == nil, url.fragment == nil else { return false }
        if host.lowercased() == "github.com" {
            return isGitHubReleaseAsset(url) || ["release-assets.githubusercontent.com", "objects.githubusercontent.com"].contains(current)
        }
        return current == host.lowercased()
    }

    static func verify(_ envelope: Data, key: Data, expectedHost: String) throws -> ToolUpdate {
        let decoder = JSONDecoder()
        let signed = try decoder.decode(Envelope.self, from: envelope)
        let signer = try Curve25519.Signing.PublicKey(rawRepresentation: key)
        guard signer.isValidSignature(signed.signature, for: signed.payload) else {
            throw HydraError.message("Проверка подписи обновления не прошла.")
        }
        let update = try decoder.decode(ToolUpdate.self, from: signed.payload)
        guard version(update.version) != nil, update.url.scheme?.lowercased() == "https",
              update.url.host?.lowercased() == expectedHost.lowercased(),
              update.url.user == nil, update.url.password == nil,
              expectedHost.lowercased() != "github.com" || isGitHubReleaseAsset(update.url),
              update.sha256.utf8.count == 64,
              update.sha256.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) }) else {
            throw HydraError.message("Некорректное описание обновления.")
        }
        return update
    }

    public func installIfNewer() async throws -> String? {
        guard let host = feed.host, feed.scheme?.lowercased() == "https" else {
            throw HydraError.message("Для обновлений нужен адрес HTTPS.")
        }
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 20
        config.timeoutIntervalForResource = 180
        let session = URLSession(configuration: config, delegate: SameHost(host), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        let (bytes, response) = try await session.bytes(from: feed)
        try Self.check(response, host: host)
        var data = Data()
        for try await byte in bytes {
            guard data.count < 64 * 1024 else { throw HydraError.message("Описание обновления слишком большое.") }
            data.append(byte)
        }
        let update = try Self.verify(data, key: publicKey, expectedHost: host)
        guard kind.accepts(update.url), let next = Self.version(update.version) else {
            throw HydraError.message("Манифест не соответствует инструменту.")
        }
        let dest = Self.managedTool(kind)
        if let installed = Self.installedManagedTool(kind) {
            let current = try await ProcessRunner.run(installed, kind.versionArgs, timeout: 40)
            guard let version = kind.detectVersion(current).flatMap(Self.version) else { return nil }
            let left = version + Array(repeating: 0, count: 4 - version.count)
            let right = next + Array(repeating: 0, count: 4 - next.count)
            if !left.lexicographicallyPrecedes(right) { return nil }
        }
        let (temporary, binaryResponse) = try await session.download(from: update.url)
        defer { try? FileManager.default.removeItem(at: temporary) }
        try Self.check(binaryResponse, host: host)
        return try await Self.installDownloadedTool(temporary, update: update, kind: kind, dest: dest)
    }

    static func installDownloadedTool(_ temporary: URL, update: ToolUpdate, kind: Kind, dest: URL) async throws -> String {
        guard kind.accepts(update.url) else { throw HydraError.message("Манифест не соответствует инструменту.") }
        let size = try temporary.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        guard (1...100 * 1024 * 1024).contains(size) else { throw HydraError.message("Некорректный размер обновления.") }
        let input = try FileHandle(forReadingFrom: temporary)
        defer { try? input.close() }
        var hash = SHA256()
        while let chunk = try input.read(upToCount: 1024 * 1024), !chunk.isEmpty {
            try Task.checkCancellation()
            hash.update(data: chunk)
        }
        guard hash.finalize().map({ String(format: "%02x", $0) }).joined() == update.sha256 else {
            throw HydraError.message("Контрольная сумма не совпала.")
        }
        let fm = FileManager.default
        let folder = dest.deletingLastPathComponent()
        try fm.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let attributes = try folder.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey])
        guard attributes.isDirectory == true, attributes.isSymbolicLink != true else {
            throw HydraError.message("Неожиданный каталог инструментов.")
        }
        let staging = folder.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: staging) }
        try fm.copyItem(at: temporary, to: staging)
        try fm.setAttributes([.posixPermissions: 0o700], ofItemAtPath: staging.path)
        let actual = try await ProcessRunner.run(staging, kind.versionArgs, timeout: 40)
        guard kind.detectVersion(actual) == update.version else {
            throw HydraError.message("Версия инструмента не соответствует подписанному манифесту.")
        }
        try Task.checkCancellation()
        if fm.fileExists(atPath: dest.path) { _ = try fm.replaceItemAt(dest, withItemAt: staging, options: .usingNewMetadataOnly) }
        else { try fm.moveItem(at: staging, to: dest) }
        return update.version
    }

    public static func configuredInstaller() -> Self? {
        guard Bundle.main.object(forInfoDictionaryKey: "SUFeedURL") == nil,
              let raw = Bundle.main.object(forInfoDictionaryKey: "HydraInstallerUpdateURL") as? String,
              let feed = URL(string: raw), isGitHubReleaseAsset(feed),
              let encoded = Bundle.main.object(forInfoDictionaryKey: "HydraToolUpdatePublicKey") as? String,
              let key = Data(base64Encoded: encoded), key.count == 32 else { return nil }
        return Self(feed: feed, publicKey: key)
    }

    static func installerName(_ item: ToolUpdate) throws -> String {
        let leaf = "HYDRA-\(item.version)-swift-arm64.dmg"
        guard version(item.version) != nil, isGitHubReleaseAsset(item.url),
              item.url.path.lowercased().hasPrefix("/slipcast-dev/hydra/releases/download/"),
              item.url.lastPathComponent == leaf else {
            throw HydraError.message("Манифест не соответствует установщику для Apple Silicon.")
        }
        return leaf
    }

    public func prefetchInstaller(current: String, downloads: URL, onDownload: @Sendable () -> Void = {}) async throws -> Bool {
        guard Self.isGitHubReleaseAsset(feed), let old = Self.version(current) else { return false }
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 30
        cfg.timeoutIntervalForResource = 600
        let session = URLSession(configuration: cfg, delegate: SameHost("github.com"), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        let (bytes, response) = try await session.bytes(from: feed)
        try Self.check(response, host: "github.com")
        var data = Data()
        for try await byte in bytes {
            guard data.count < 64 * 1024 else { throw HydraError.message("Слишком большой манифест.") }
            data.append(byte)
        }
        let item = try Self.verify(data, key: publicKey, expectedHost: "github.com")
        guard let next = Self.version(item.version),
              (old + Array(repeating: 0, count: 4 - old.count))
                .lexicographicallyPrecedes(next + Array(repeating: 0, count: 4 - next.count)) else { return false }
        let leaf = try Self.installerName(item)
        let folder = downloads.appendingPathComponent("HYDRA Updates", isDirectory: true)
        let final = folder.appendingPathComponent(leaf)
        if FileManager.default.fileExists(atPath: final.path) { return false }
        onDownload()
        let (temporary, reply) = try await session.download(from: item.url)
        defer { try? FileManager.default.removeItem(at: temporary) }
        try Self.check(reply, host: "github.com")
        return try Self.saveInstaller(temporary, item: item, folder: folder)
    }

    static func saveInstaller(_ downloaded: URL, item: ToolUpdate, folder: URL) throws -> Bool {
        let leaf = try installerName(item)
        let size = try downloaded.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        guard (1...512 * 1024 * 1024).contains(size) else { throw HydraError.message("Некорректный размер DMG.") }
        let file = try FileHandle(forReadingFrom: downloaded)
        defer { try? file.close() }
        var hash = SHA256()
        var bytes = 0
        while let block = try file.read(upToCount: 1024 * 1024), !block.isEmpty {
            bytes += block.count
            guard bytes <= 512 * 1024 * 1024 else { throw HydraError.message("DMG слишком большой.") }
            try Task.checkCancellation()
            hash.update(data: block)
        }
        guard hash.finalize().map({ String(format: "%02x", $0) }).joined() == item.sha256 else {
            throw HydraError.message("Контрольная сумма DMG не совпала.")
        }
        let fm = FileManager.default
        try fm.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let values = try folder.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey])
        guard values.isDirectory == true, values.isSymbolicLink != true else {
            throw HydraError.message("Неожиданный путь для обновлений.")
        }
        let stage = folder.appendingPathComponent("." + UUID().uuidString + ".part")
        defer { try? fm.removeItem(at: stage) }
        try fm.copyItem(at: downloaded, to: stage)
        try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: stage.path)
        var location = stage
        var quarantine = URLResourceValues()
        quarantine.quarantineProperties = ["LSQuarantineAgentName": "HYDRA", "LSQuarantineType": "LSQuarantineTypeOtherDownload"]
        try location.setResourceValues(quarantine)
        try Task.checkCancellation()
        do { try fm.linkItem(at: stage, to: folder.appendingPathComponent(leaf)); return true }
        catch let err as NSError where err.domain == NSCocoaErrorDomain && err.code == CocoaError.fileWriteFileExists.rawValue {
            return false
        }
    }

    private static func check(_ response: URLResponse, host: String) throws {
        guard let http = response as? HTTPURLResponse, http.statusCode == 200,
              let url = http.url, Self.sameTransport(url, host: host)
        else { throw HydraError.message("Сервер обновлений вернул неожиданный ответ.") }
    }

    private final class SameHost: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
        let host: String
        init(_ host: String) { self.host = host.lowercased() }
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                        completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
            let url = request.url
            completionHandler(url.map { ToolUpdates.sameTransport($0, host: host) } == true ? request : nil)
        }
    }
}

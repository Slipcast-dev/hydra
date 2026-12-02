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

    public init(feed: URL, publicKey: Data) {
        self.feed = feed; self.publicKey = publicKey
    }

    public static func configured() -> Self? {
        guard let text = Bundle.main.object(forInfoDictionaryKey: "HydraToolUpdateURL") as? String,
              let feed = Downloader.validURL(text), feed.scheme?.lowercased() == "https",
              let b64 = Bundle.main.object(forInfoDictionaryKey: "HydraToolUpdatePublicKey") as? String,
              let key = Data(base64Encoded: b64), key.count == 32 else { return nil }
        return Self(feed: feed, publicKey: key)
    }

    public static func managedTool(home: URL = FileManager.default.homeDirectoryForCurrentUser) -> URL {
        home.appendingPathComponent("Library/Application Support/HYDRA Swift/Tools/yt-dlp")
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
        guard let next = Self.version(update.version) else { return nil }
        let dest = Self.managedTool()
        for installed in Set([dest, Downloader.locateTool("yt-dlp")].compactMap { $0 }) {
            if FileManager.default.isExecutableFile(atPath: installed.path) {
                let current = try await ProcessRunner.run(installed, ["--version"], timeout: 10)
                guard let version = Self.version(String(decoding: current, as: UTF8.self)) else {
                    throw HydraError.message("Не удалось определить текущую версию yt-dlp.")
                }
                if !version.lexicographicallyPrecedes(next) { return nil }
            }
        }
        let (temporary, binaryResponse) = try await session.download(from: update.url)
        try Self.check(binaryResponse, host: host)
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
        let staging = folder.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: staging) }
        try fm.copyItem(at: temporary, to: staging)
        try fm.setAttributes([.posixPermissions: 0o700], ofItemAtPath: staging.path)
        try Task.checkCancellation()
        if fm.fileExists(atPath: dest.path) { _ = try fm.replaceItemAt(dest, withItemAt: staging, options: .usingNewMetadataOnly) }
        else { try fm.moveItem(at: staging, to: dest) }
        return update.version
    }

    private static func check(_ response: URLResponse, host: String) throws {
        guard let http = response as? HTTPURLResponse, http.statusCode == 200,
              http.url?.scheme?.lowercased() == "https", http.url?.host?.lowercased() == host.lowercased()
        else { throw HydraError.message("Сервер обновлений вернул неожиданный ответ.") }
    }

    private final class SameHost: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
        let host: String
        init(_ host: String) { self.host = host.lowercased() }
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                        completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
            let url = request.url
            completionHandler(url?.scheme?.lowercased() == "https" && url?.host?.lowercased() == host
                              && url?.user == nil && url?.password == nil ? request : nil)
        }
    }
}

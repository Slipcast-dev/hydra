import Foundation

public struct Format: Decodable, Sendable {
    let vcodec: String?
    let acodec: String?
    let height: Int?
    let abr: Double?
    let tbr: Double?
    let filesize: Double?
    let filesize_approx: Double?
}

public struct Video: Decodable, Sendable {
    public let title: String
    public let uploader: String?
    public let duration: Double?
    public let thumbnail: String?
    let formats: [Format]?
}

public struct Analysis: Sendable {
    public let video: Video
    let metadata: Data
}

public struct Choice: Identifiable, Sendable {
    public let id: String
    public let label: String
    let arguments: [String]
}

public enum DownloadEvent: Sendable {
    case progress(bytes: Double, total: Double?, speed: Double?, seconds: Double?)
    case processing
}

public struct Downloader: Sendable {
    public let ytDlp: URL
    public let ffmpeg: URL
    public init(ytDlp: URL, ffmpeg: URL) { self.ytDlp = ytDlp; self.ffmpeg = ffmpeg }

    public static func validURL(_ input: String) -> URL? {
        let clean = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty, clean.count <= 8192,
              !clean.unicodeScalars.contains(where: { CharacterSet.whitespacesAndNewlines.contains($0) || CharacterSet.controlCharacters.contains($0) }),
              let parts = URLComponents(string: clean), ["http", "https"].contains(parts.scheme?.lowercased() ?? ""),
              let host = parts.host, !host.isEmpty, parts.user == nil, parts.password == nil else { return nil }
        return parts.url
    }

    public static func locateTool(_ name: String, bundled: URL? = Bundle.main.resourceURL) -> URL? {
        if let kind = ToolUpdates.Kind(rawValue: name),
           let managed = ToolUpdates.installedManagedTool(kind) { return managed }
        let locations = [bundled?.appendingPathComponent("Tools"),
                         URL(fileURLWithPath: "/opt/homebrew/bin"), URL(fileURLWithPath: "/usr/local/bin")].compactMap { $0 }
        return locations.map { $0.appendingPathComponent(name) }.first {
            FileManager.default.isExecutableFile(atPath: $0.path)
        }
    }

    public static func installed() throws -> Downloader {
        guard let yt = locateTool("yt-dlp"), let ff = locateTool("ffmpeg") else {
            throw HydraError.message("Не найдены yt-dlp и/или ffmpeg. Используйте сборку со встроенными инструментами или установите их через Homebrew.")
        }
        return Downloader(ytDlp: yt, ffmpeg: ff)
    }

    private static let common = ["--ignore-config", "--no-playlist", "--no-warnings", "--no-exec"]

    public func probe(_ url: URL) async throws -> Analysis {
        try await Self.probe(url, using: ytDlp)
    }

    public static func probe(_ url: URL, using ytDlp: URL) async throws -> Analysis {
        guard Self.validURL(url.absoluteString) != nil else { throw HydraError.message("Некорректная ссылка.") }
        let data = try await ProcessRunner.run(ytDlp, Self.common + ["-J", "--", url.absoluteString], timeout: 120)
        do { return Analysis(video: try JSONDecoder().decode(Video.self, from: data), metadata: data) }
        catch { throw HydraError.message("Не удалось разобрать данные видео.") }
    }

    public static func choices(for video: Video) -> [Choice] {
        let formats = video.formats ?? []
        func bestSize(_ candidates: [Format], rank: (Format) -> Double) -> Double {
            guard let format = candidates.max(by: { rank($0) < rank($1) }) else { return 0 }
            return format.filesize ?? format.filesize_approx ?? 0
        }
        func suffix(_ available: Double) -> String {
            guard available.isFinite, available > 0, available < 1e17 else { return "" }
            let units = ["B", "KB", "MB", "GB"]
            var value = available
            var i = 0
            while value >= 1024 && i < units.count - 1 { value /= 1024; i += 1 }
            let label = value >= 10 || i == 0 ? String(Int(value.rounded())) : String(format: "%.1f", value)
            return " · ~\(label) \(units[i])"
        }
        let audioSize = bestSize(formats.filter {
            $0.acodec != nil && $0.acodec != "none" && ($0.vcodec == "none" || $0.vcodec == nil)
        }) { $0.abr ?? $0.tbr ?? 0 }
        let heights = Set(formats.compactMap { f -> Int? in
            guard let codec = f.vcodec, codec != "none", let height = f.height, height > 0 else { return nil }
            return height
        }).sorted(by: >).prefix(8)
        var options = heights.map { h in
            let matching = formats.filter { $0.height == h && $0.vcodec != nil && $0.vcodec != "none" }
            let best = matching.max { ($0.tbr ?? 0) < ($1.tbr ?? 0) }
            let videoSize = best?.filesize ?? best?.filesize_approx ?? 0
            let predicted = videoSize + ((best?.acodec == "none" || best?.acodec == nil) ? audioSize : 0)
            return Choice(id: "\(h)", label: "\(h)p · mp4" + suffix(predicted), arguments: [
                "-f", "bv*[height=\(h)]+ba/b[height=\(h)]/bv*[height<=\(h)]+ba/b", "--merge-output-format", "mp4"
            ])
        }
        if options.isEmpty {
            options.append(Choice(id: "best", label: "лучшее качество · mp4",
                                  arguments: ["-f", "bv*+ba/b", "--merge-output-format", "mp4"]))
        }
        return options + [Choice(id: "mp3", label: "только аудио · mp3" + suffix(audioSize),
                                 arguments: ["-f", "ba/b", "-x", "--audio-format", "mp3", "--audio-quality", "0"])]
    }

    public static func event(for raw: String) -> DownloadEvent? {
        let line = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if line.hasPrefix("[Merger]") || line.hasPrefix("[ExtractAudio]") { return .processing }
        guard line.hasPrefix("HYDRA|") else { return nil }
        let fields = line.dropFirst(6).split(separator: "|", omittingEmptySubsequences: false)
        guard fields.count == 5, let bytes = Double(fields[0]), bytes.isFinite, bytes >= 0 else { return nil }
        func positive(_ i: Int) -> Double? {
            guard let value = Double(fields[i]), value.isFinite, value > 0 else { return nil }
            return value
        }
        return .progress(bytes: bytes, total: positive(1) ?? positive(2), speed: positive(3), seconds: positive(4))
    }

    public func download(_ url: URL, analysis: Analysis? = nil, choice: Choice, destination: URL,
                         event: @escaping @Sendable (DownloadEvent) -> Void) async throws -> URL {
        guard Self.validURL(url.absoluteString) != nil, destination.isFileURL else {
            throw HydraError.message("Некорректная ссылка или папка.")
        }
        try Task.checkCancellation()
        let fm = FileManager.default
        let destination = destination.resolvingSymlinksInPath()
        try fm.createDirectory(at: destination, withIntermediateDirectories: true)
        let stage = destination.appendingPathComponent(".hydra-swift-\(UUID().uuidString)", isDirectory: true)
        try fm.createDirectory(at: stage, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        defer { try? fm.removeItem(at: stage) }
        let template = "HYDRA|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s"
        let arguments = choice.arguments + Self.common + [
            "--newline", "--no-quiet", "--progress", "--progress-template", "download:\(template)",
            "--print", "after_move:HYDRA_FILE|%(filepath)s", "--no-simulate", "--no-overwrites",
            "--ffmpeg-location", ffmpeg.deletingLastPathComponent().path,
            "-o", stage.appendingPathComponent("%(title).60s.%(ext)s").path
        ]
        let receive: @Sendable (String) -> Void = { line in
            if let update = Self.event(for: line) { event(update) }
        }
        let data: Data
        if let analysis {
            let info = stage.appendingPathComponent("probe.json")
            try analysis.metadata.write(to: info, options: .withoutOverwriting)
            try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: info.path)
            do {
                data = try await ProcessRunner.run(ytDlp, arguments + ["--load-info-json", info.path],
                                                   timeout: 3 * 60 * 60, onErrorLine: receive, onLine: receive)
            } catch {
                try Task.checkCancellation()
                let message = error.localizedDescription.lowercased()
                guard message.contains("403") || message.contains("410") || message.contains("expired") else { throw error }
                data = try await ProcessRunner.run(ytDlp, arguments + ["--", url.absoluteString],
                                                   timeout: 3 * 60 * 60, onErrorLine: receive, onLine: receive)
            }
        } else {
            data = try await ProcessRunner.run(ytDlp, arguments + ["--", url.absoluteString],
                                               timeout: 3 * 60 * 60, onErrorLine: receive, onLine: receive)
        }
        try Task.checkCancellation()
        let markers = String(decoding: data, as: UTF8.self).split(whereSeparator: \.isNewline)
        guard let path = markers.last(where: { $0.hasPrefix("HYDRA_FILE|") }).map({ String($0.dropFirst(11)) }),
              !path.isEmpty else { throw HydraError.message("Инструмент не сообщил имя готового файла.") }
        let file = URL(fileURLWithPath: path).standardizedFileURL.resolvingSymlinksInPath()
        guard file.deletingLastPathComponent().path == stage.path,
              ["mp4", "mp3", "mkv", "webm", "m4a", "mov"].contains(file.pathExtension.lowercased()),
              (try? file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true else {
            throw HydraError.message("Готовый файл не найден в папке загрузки.")
        }
        let name = file.deletingPathExtension().lastPathComponent
        let ext = file.pathExtension
        for index in 0..<10_000 {
            let base = index == 0 ? name : "\(name) (\(index + 1))"
            let candidate = destination.appendingPathComponent(base + (ext.isEmpty ? "" : ".\(ext)"))
            do {
                try fm.moveItem(at: file, to: candidate)
                return candidate
            } catch let error as NSError {
                if error.domain != NSCocoaErrorDomain || error.code != CocoaError.fileWriteFileExists.rawValue {
                    throw error
                }
            }
        }
        throw HydraError.message("Не удалось подобрать свободное имя файла.")
    }
}

import CryptoKit
import Foundation
import XCTest
@testable import HydraCore

final class HydraCoreTests: XCTestCase {
    func testFirstToolInstallAndTamperedReplacement() async throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: folder) }
        let downloaded = folder.appendingPathComponent("download")
        let dest = folder.appendingPathComponent("tools/ffmpeg")
        let bytes = Data("#!/bin/sh\nprintf '%s\\n' 'ffmpeg version 8.0.2'\n".utf8)
        try bytes.write(to: downloaded)
        let hash = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
        let url = URL(string: "https://github.com/Slipcast-dev/hydra/releases/download/v1.2.0/ffmpeg-macos-arm64")!
        let good = ToolUpdate(version: "8.0.2", url: url, sha256: hash)
        let installed = try await ToolUpdates.installDownloadedTool(downloaded, update: good, kind: .ffmpeg, dest: dest)
        XCTAssertEqual(installed, "8.0.2")
        XCTAssertTrue(FileManager.default.isExecutableFile(atPath: dest.path))
        try Data("tampered".utf8).write(to: downloaded)
        do {
            _ = try await ToolUpdates.installDownloadedTool(downloaded, update: good, kind: .ffmpeg, dest: dest)
            XCTFail("Accepted tampered binary")
        } catch { }
        XCTAssertEqual(try Data(contentsOf: dest), bytes)
    }

    func testDesktopToolAssetMatchesAppleSiliconAndVersion() {
        let base = "https://github.com/Slipcast-dev/hydra/releases/download/v1.2.0/"
        XCTAssertTrue(ToolUpdates.Kind.ffmpeg.accepts(URL(string: base + "ffmpeg-macos-arm64")!))
        XCTAssertFalse(ToolUpdates.Kind.ffmpeg.accepts(URL(string: base + "ffmpeg-macos-x64")!))
        XCTAssertFalse(ToolUpdates.Kind.ffmpeg.accepts(URL(string: base + "yt-dlp")!))
        XCTAssertTrue(ToolUpdates.Kind.ytDlp.accepts(URL(string: base + "yt-dlp")!))
        XCTAssertEqual(ToolUpdates.Kind.ffmpeg.detectVersion(Data("ffmpeg version 8.0.2 Copyright".utf8)), "8.0.2")
        XCTAssertNil(ToolUpdates.Kind.ffmpeg.detectVersion(Data("tool version 8.0.2".utf8)))
    }

    func testURLRejectsNonHTTPAndCredentials() {
        XCTAssertNotNil(Downloader.validURL(" https://example.org/watch?v=3 "))
        for value in ["file:///etc/hosts", "https://user@host.com/", "--exec", "https://x.org/\na", "https://"] {
            XCTAssertNil(Downloader.validURL(value), value)
        }
    }

    func testChoiceOrderingDedupAndMP3() throws {
        let data = Data(#"{"title":"demo","formats":[{"vcodec":"avc1","height":360},{"vcodec":"vp9","height":1080},{"vcodec":"avc1","height":1080},{"vcodec":"none","height":1440}]}"#.utf8)
        let video = try JSONDecoder().decode(Video.self, from: data)
        XCTAssertEqual(Downloader.choices(for: video).map(\.id), ["1080", "360", "mp3"])
    }

    func testProgressUsesEstimateWhenTotalUnknown() {
        guard case .progress(let bytes, let total, let speed, let seconds) =
                Downloader.event(for: "HYDRA|4|NA|10|3|2") else { return XCTFail("Missing progress") }
        XCTAssertEqual(bytes, 4); XCTAssertEqual(total, 10); XCTAssertEqual(speed, 3); XCTAssertEqual(seconds, 2)
        XCTAssertNil(Downloader.event(for: "HYDRA|nan|1|1|1|1"))
        guard case .processing = Downloader.event(for: "[Merger] processing") else { return XCTFail("Missing processing") }
    }

    func testProcessCanReturnOutputAndArgumentIsNotEvaluated() async throws {
        let data = try await ProcessRunner.run(URL(fileURLWithPath: "/bin/echo"), ["$(not-a-command)"], timeout: 5)
        XCTAssertEqual(String(decoding: data, as: UTF8.self), "$(not-a-command)\n")
    }

    func testProcessCancellation() async throws {
        let job = Task { try await ProcessRunner.run(URL(fileURLWithPath: "/bin/sleep"), ["15"], timeout: 5) }
        try await Task.sleep(for: .milliseconds(100))
        job.cancel()
        do { _ = try await job.value; XCTFail("Expected cancellation") }
        catch is CancellationError {}
        catch { XCTFail("Unexpected error: \(error)") }
    }

    func testTimeout() async {
        do {
            _ = try await ProcessRunner.run(URL(fileURLWithPath: "/bin/sleep"), ["15"], timeout: 0.1)
            XCTFail("Expected timeout")
        } catch is HydraError {} catch { XCTFail("Unexpected error: \(error)") }
    }

    func testUpdateRejectsTamperedPayloadAndWrongHost() throws {
        let privateKey = Curve25519.Signing.PrivateKey()
        let payload = Data(("{" + #""version":"2026.12.02","url":"https://updates.example/yt-dlp","sha256":""# +
                            String(repeating: "a", count: 64) + "\"}").utf8)
        let signature = try privateKey.signature(for: payload)
        func envelope(_ data: Data) throws -> Data {
            try JSONSerialization.data(withJSONObject: ["payload": data.base64EncodedString(),
                                                         "signature": signature.base64EncodedString()])
        }
        let key = privateKey.publicKey.rawRepresentation
        XCTAssertEqual(try ToolUpdates.verify(envelope(payload), key: key, expectedHost: "updates.example").version, "2026.12.02")
        XCTAssertThrowsError(try ToolUpdates.verify(envelope(payload), key: key, expectedHost: "other.example"))
        XCTAssertThrowsError(try ToolUpdates.verify(envelope(payload + Data([32])), key: key, expectedHost: "updates.example"))
    }

    func testProcessDeliversProgressBeforeChildFinishes() async throws {
        let fm = FileManager.default
        let folder = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? fm.removeItem(at: folder) }
        let outAck = folder.appendingPathComponent("stdout.seen")
        let errAck = folder.appendingPathComponent("stderr.seen")
        let fixture = """
        printf 'progress-stdout\n'
        printf 'progress-stderr\n' >&2
        for ((i=0; i<100; i++)); do
            [[ -f "$1" && -f "$2" ]] && { printf 'finished\n'; exit 0; }
            sleep 0.02
        done
        printf 'Progress was not delivered while the child was running.\n' >&2
        exit 23
        """
        let data = try await ProcessRunner.run(URL(fileURLWithPath: "/bin/bash"),
            ["-c", fixture, "fixture", outAck.path, errAck.path], timeout: 10,
            onErrorLine: { if $0 == "progress-stderr" { try? Data().write(to: errAck) } },
            onLine: { if $0 == "progress-stdout" { try? Data().write(to: outAck) } })
        XCTAssertTrue(String(decoding: data, as: UTF8.self).contains("finished"))
    }

    func testDownloadProgressFromStderrWithoutKnownSize() async throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        defer { try? fm.removeItem(at: root) }
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        let fixture = root.appendingPathComponent("fixture")
        let content = """
        #!/bin/bash
        set -eu
        out=''
        while [[ $# -gt 0 ]]; do
            if [[ $1 == -o ]]; then out="$(dirname "$2")"; shift 2; else shift; fi
        done
        printf 'HYDRA|1024|NA|NA|512|NA\n' >&2
        printf '%s' 'fixture' > "$out/Fixture.mp4"
        printf 'HYDRA_FILE|%s\n' "$out/Fixture.mp4"
        """
        try Data(content.utf8).write(to: fixture)
        try fm.setAttributes([.posixPermissions: 0o700], ofItemAtPath: fixture.path)
        let url = try XCTUnwrap(Downloader.validURL("https://example.net/video"))
        let downloader = Downloader(ytDlp: fixture, ffmpeg: URL(fileURLWithPath: "/usr/bin/true"))
        let seen = ProgressSamples()
        _ = try await downloader.download(url, choice: Choice(id: "test", label: "test", arguments: []), destination: root) { event in
            if case .progress(let bytes, let total, _, _) = event { seen.add(bytes: bytes, total: total) }
        }
        XCTAssertEqual(seen.snapshot().first?.0, 1024)
        XCTAssertNil(seen.snapshot().first?.1)
    }

    func testOfflineProbeDownloadAndResultCollision() async throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        defer { try? fm.removeItem(at: root) }
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        let fixture = root.appendingPathComponent("fixture")
        let content = """
        #!/bin/bash
        set -eu
        output=''
        while [[ $# -gt 0 ]]; do
            case "$1" in
                -J) printf '%s\\n' '{"title":"Fixture","formats":[{"vcodec":"av1","height":720}]}'; exit 0 ;;
                -o) output="$(dirname "$2")"; shift 2 ;;
                --load-info-json) [[ -s "$2" ]]; shift 2 ;;
                *) shift ;;
            esac
        done
        printf 'fixture-file' > "$output/Fixture.mp4"
        printf '%s\\n' 'HYDRA|1|1|1|1|0' "HYDRA_FILE|$output/Fixture.mp4"
        """
        try Data(content.utf8).write(to: fixture)
        try fm.setAttributes([.posixPermissions: 0o700], ofItemAtPath: fixture.path)
        let url = try XCTUnwrap(Downloader.validURL("https://example.net/video"))
        let downloader = Downloader(ytDlp: fixture, ffmpeg: URL(fileURLWithPath: "/usr/bin/true"))
        // Analyzing a URL can proceed while FFmpeg is still downloading.
        let analysis = try await Downloader.probe(url, using: fixture)
        XCTAssertEqual(analysis.video.title, "Fixture")
        let choice = try XCTUnwrap(Downloader.choices(for: analysis.video).first)
        let out = root.appendingPathComponent("output", isDirectory: true)
        try fm.createDirectory(at: out, withIntermediateDirectories: true)
        let existing = out.appendingPathComponent("Fixture.mp4")
        try Data("old".utf8).write(to: existing)
        let result = try await downloader.download(url, analysis: analysis, choice: choice, destination: out) { _ in }
        XCTAssertEqual(result.lastPathComponent, "Fixture (2).mp4")
        XCTAssertEqual(try String(contentsOf: existing, encoding: .utf8), "old")
        XCTAssertEqual(try String(contentsOf: result, encoding: .utf8), "fixture-file")
        XCTAssertEqual(Set(try fm.contentsOfDirectory(atPath: out.path)), ["Fixture.mp4", "Fixture (2).mp4"])
    }

    func testManualInstallerChecksArchitectureAndChecksumWithoutOverwriting() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: root) }
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        let input = root.appendingPathComponent("original")
        let bytes = Data("test-only image bytes".utf8)
        try bytes.write(to: input)
        let folder = root.appendingPathComponent("HYDRA Updates")
        let sha = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
        let url = try XCTUnwrap(URL(string: "https://github.com/Slipcast-dev/hydra/releases/download/v1.2.0/HYDRA-1.2.0-swift-arm64.dmg"))
        let item = ToolUpdate(version: "1.2.0", url: url, sha256: sha)
        XCTAssertTrue(try ToolUpdates.saveInstaller(input, item: item, folder: folder))
        XCTAssertFalse(try ToolUpdates.saveInstaller(input, item: item, folder: folder))
        let saved = folder.appendingPathComponent(url.lastPathComponent)
        XCTAssertEqual(try Data(contentsOf: saved), bytes)
        XCTAssertNotNil(try saved.resourceValues(forKeys: [.quarantinePropertiesKey]).quarantineProperties)
        let mismatch = ToolUpdate(version: "1.2.0", url: url, sha256: String(repeating: "f", count: 64))
        XCTAssertThrowsError(try ToolUpdates.saveInstaller(input, item: mismatch, folder: folder))
        let intel = try XCTUnwrap(URL(string: "https://github.com/Slipcast-dev/hydra/releases/download/v1.2.0/HYDRA-1.2.0-electron-x64.dmg"))
        XCTAssertThrowsError(try ToolUpdates.installerName(ToolUpdate(version: "1.2.0", url: intel, sha256: sha)))
        XCTAssertEqual(try fm.contentsOfDirectory(atPath: folder.path), [url.lastPathComponent])
    }

    func testPreferencesDoNotOverwriteLegacy() throws {
        let home = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: home) }
        let legacy = home.appendingPathComponent(".config/hydra")
        try FileManager.default.createDirectory(at: legacy, withIntermediateDirectories: true)
        let file = legacy.appendingPathComponent("settings.json")
        let original = Data(#"{"outDir":"/tmp","themeMode":"dark"}"#.utf8)
        try original.write(to: file)
        var settings = Preferences.load(home: home)
        XCTAssertEqual(settings.outDir, "/tmp")
        XCTAssertEqual(settings.themeMode, .dark)
        settings.themeMode = .light
        try settings.save(home: home)
        XCTAssertEqual(Preferences.load(home: home).themeMode, .light)
        XCTAssertEqual(try Data(contentsOf: file), original)
    }
}


final class ProgressSamples: @unchecked Sendable {
    private let lock = NSLock()
    private var entries: [(Double, Double?)] = []
    func add(bytes: Double, total: Double?) { lock.lock(); defer { lock.unlock() }; entries.append((bytes, total)) }
    func snapshot() -> [(Double, Double?)] { lock.lock(); defer { lock.unlock() }; return entries }
}

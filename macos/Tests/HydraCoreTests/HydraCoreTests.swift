import CryptoKit
import Foundation
import XCTest
@testable import HydraCore

final class HydraCoreTests: XCTestCase {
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
        let analysis = try await downloader.probe(url)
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

import Foundation
import XCTest
@testable import HydraCore

final class RealMediaTests: XCTestCase {
    func testMP4AndMP3ThroughRealTools() async throws {
        let env = ProcessInfo.processInfo.environment
        guard let source = env["HYDRA_SMOKE_SOURCE"], let url = Downloader.validURL(source),
              url.host == "127.0.0.1",
              let yt = env["HYDRA_SMOKE_YTDLP"], let ff = env["HYDRA_SMOKE_FFMPEG"] else {
            throw XCTSkip("Run scripts/smoke-swift-media.sh to enable the local media test.")
        }
        let out = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: out) }
        let downloader = Downloader(ytDlp: URL(fileURLWithPath: yt), ffmpeg: URL(fileURLWithPath: ff))
        let info = try await downloader.probe(url)
        let formats = Downloader.choices(for: info.video)
        for ext in ["mp4", "mp3"] {
            let choice = try XCTUnwrap(ext == "mp3" ? formats.last : formats.first)
            let samples = ProgressSamples()
            let file = try await downloader.download(url, analysis: info, choice: choice, destination: out) { event in
                if case .progress(let bytes, let total, _, _) = event { samples.add(bytes: bytes, total: total) }
            }
            XCTAssertTrue(samples.snapshot().contains { $0.0 > 0 }, "No byte progress received for \(ext)")
            XCTAssertEqual(file.pathExtension, ext)
            let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
            XCTAssertGreaterThan(size, 100)
            _ = try await ProcessRunner.run(URL(fileURLWithPath: ff),
                                            ["-v", "error", "-i", file.path, "-f", "null", "-"], timeout: 20)
        }
    }
}

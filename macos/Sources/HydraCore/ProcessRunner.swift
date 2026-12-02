import Foundation
import Darwin

public enum HydraError: LocalizedError {
    case message(String)
    public var errorDescription: String? {
        switch self { case .message(let text): return text }
    }
}

public enum ProcessRunner {
    public static func run(
        _ executable: URL, _ arguments: [String], timeout: TimeInterval,
        onErrorLine: @escaping @Sendable (String) -> Void = { _ in },
        onLine: @escaping @Sendable (String) -> Void = { _ in }
    ) async throws -> Data {
        let job = Job()
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { continuation in
                DispatchQueue.global(qos: .userInitiated).async {
                    do { continuation.resume(returning: try job.run(executable, arguments, timeout, onLine, onErrorLine)) }
                    catch { continuation.resume(throwing: error) }
                }
            }
        } onCancel: { job.stop(.cancelled) }
    }

    private final class Job: @unchecked Sendable {
        enum Stop { case cancelled, timeout, overflow }
        private let lock = NSLock()
        private var pid: pid_t = 0
        private var stopReason: Stop?

        func stop(_ reason: Stop) {
            lock.lock()
            defer { lock.unlock() }
            guard stopReason == nil else { return }
            stopReason = reason
            guard pid > 0 else { return }
            let target = pid
            Darwin.kill(-target, SIGTERM)
            DispatchQueue.global().asyncAfter(deadline: .now() + 1) { [self] in
                lock.lock()
                defer { lock.unlock() }
                if pid == target { Darwin.kill(-target, SIGKILL) }
            }
        }

        func run(_ executable: URL, _ args: [String], _ timeout: TimeInterval,
                 _ onLine: @escaping @Sendable (String) -> Void,
                 _ onErrorLine: @escaping @Sendable (String) -> Void) throws -> Data {
            let stdout = Pipe(), stderr = Pipe()
            let outWrite = stdout.fileHandleForWriting, errWrite = stderr.fileHandleForWriting
            var attributes: posix_spawnattr_t?
            var actions: posix_spawn_file_actions_t?
            try check(posix_spawnattr_init(&attributes))
            defer { posix_spawnattr_destroy(&attributes) }
            try check(posix_spawn_file_actions_init(&actions))
            defer { posix_spawn_file_actions_destroy(&actions) }
            try check(posix_spawnattr_setflags(&attributes, Int16(POSIX_SPAWN_SETPGROUP)))
            try check(posix_spawnattr_setpgroup(&attributes, 0))
            try check(posix_spawn_file_actions_addopen(&actions, STDIN_FILENO, "/dev/null", O_RDONLY, 0))
            try check(posix_spawn_file_actions_adddup2(&actions, outWrite.fileDescriptor, STDOUT_FILENO))
            try check(posix_spawn_file_actions_adddup2(&actions, errWrite.fileDescriptor, STDERR_FILENO))
            for fd in [outWrite.fileDescriptor, errWrite.fileDescriptor,
                       stdout.fileHandleForReading.fileDescriptor, stderr.fileHandleForReading.fileDescriptor] {
                try check(posix_spawn_file_actions_addclose(&actions, fd))
            }

            let allowedEnv: Set<String> = ["HOME", "TMPDIR", "LANG", "LC_ALL", "PATH", "SSL_CERT_FILE", "SSL_CERT_DIR"]
            var env = ProcessInfo.processInfo.environment.filter { allowedEnv.contains($0.key) }
            env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
            var argv: [UnsafeMutablePointer<CChar>?] = ([executable.path] + args).map { strdup($0) } + [nil]
            var envp: [UnsafeMutablePointer<CChar>?] = env.map { strdup("\($0.key)=\($0.value)") } + [nil]
            defer { argv.forEach { free($0) }; envp.forEach { free($0) } }
            var child: pid_t = 0
            lock.lock()
            guard stopReason == nil else { lock.unlock(); throw CancellationError() }
            let result = posix_spawn(&child, executable.path, &actions, &attributes, &argv, &envp)
            if result == 0 { pid = child }
            lock.unlock()
            outWrite.closeFile()
            errWrite.closeFile()
            try check(result)

            let timer = DispatchWorkItem { [weak self] in self?.stop(.timeout) }
            DispatchQueue.global().asyncAfter(deadline: .now() + timeout, execute: timer)
            let group = DispatchGroup()
            let out = Capture(), err = Capture()
            group.enter()
            DispatchQueue.global(qos: .utility).async {
                self.drain(stdout.fileHandleForReading, capture: out, maximum: 32 * 1024 * 1024,
                           tail: false, onLine: onLine)
                group.leave()
            }
            group.enter()
            DispatchQueue.global(qos: .utility).async {
                self.drain(stderr.fileHandleForReading, capture: err, maximum: 64 * 1024,
                           tail: true, onLine: onErrorLine)
                group.leave()
            }
            // Drain both pipes before reaping. Keeping the leader unreaped also prevents its
            // process-group ID from being reused while cancellation is still possible.
            group.wait()
            var status: Int32 = 0
            lock.lock()
            var waited: pid_t = -1
            repeat { waited = waitpid(child, &status, WNOHANG)
                if waited == 0 { lock.unlock(); usleep(10_000); lock.lock() }
            } while waited == 0 || (waited < 0 && errno == EINTR)
            pid = 0
            let stopped = stopReason
            lock.unlock()
            timer.cancel()
            switch stopped {
            case .cancelled: throw CancellationError()
            case .timeout: throw HydraError.message("Инструмент не ответил вовремя.")
            case .overflow: throw HydraError.message("Ответ инструмента слишком большой.")
            case nil: break
            }
            guard waited == child && status == 0 else {
                let message = String(decoding: err.data.suffix(4096), as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
                throw HydraError.message(message.isEmpty ? "Инструмент завершился с ошибкой." : message)
            }
            return out.data
        }

        private func check(_ code: Int32) throws {
            if code != 0 { throw NSError(domain: NSPOSIXErrorDomain, code: Int(code)) }
        }

        private final class Capture: @unchecked Sendable { var data = Data() }

        private func drain(_ handle: FileHandle, capture: Capture, maximum: Int, tail: Bool,
                           onLine: @escaping @Sendable (String) -> Void) {
            defer { try? handle.close() }
            var line = Data()
            var discardingLongLine = false
            let maximumLine = 64 * 1024
            var buffer = [UInt8](repeating: 0, count: 32 * 1024)
            while true {
                // Use a single pipe read: Foundation can wait for the full requested
                // byte count or EOF and withhold short progress lines until exit.
                let count = buffer.withUnsafeMutableBytes { bytes in
                    Darwin.read(handle.fileDescriptor, bytes.baseAddress!, bytes.count)
                }
                if count < 0 && errno == EINTR { continue }
                guard count > 0 else { break }
                let chunk = Data(buffer.prefix(count))
                if tail {
                    capture.data.append(chunk)
                    if capture.data.count > maximum { capture.data.removeFirst(capture.data.count - maximum) }
                } else if capture.data.count + chunk.count <= maximum {
                    capture.data.append(chunk)
                } else {
                    stop(.overflow)
                    continue
                }
                line.append(chunk)
                while let end = line.firstIndex(of: 10) {
                    if !discardingLongLine && line.distance(from: line.startIndex, to: end) <= maximumLine {
                        onLine(String(decoding: line[..<end], as: UTF8.self))
                    }
                    discardingLongLine = false
                    line.removeSubrange(...end)
                }
                if line.count > maximumLine {
                    line.removeAll(keepingCapacity: true)
                    discardingLongLine = true
                }
            }
            if !discardingLongLine && !line.isEmpty { onLine(String(decoding: line, as: UTF8.self)) }
        }
    }
}

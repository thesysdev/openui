// A local HTTP fixture for Image with generated pixels and a log of requests
// (openui-rs's PhotoLoopback, trimmed to the paths these tests use). Nothing
// here reaches the internet: the server listens on 127.0.0.1.
#if os(macOS)
import Foundation
import XCTest

@MainActor final class PhotoLoopback {
    private let directory: URL
    private let server: Process
    let base: URL

    private init(directory: URL, server: Process, port: UInt16) throws {
        self.directory = directory
        self.server = server
        base = try XCTUnwrap(URL(string: "http://127.0.0.1:\(port)"))
    }

    static func start() throws -> PhotoLoopback {
        let directory = FileManager.default.temporaryDirectory.appending(path: "Photo-\(UUID())")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
        let server = Process()
        server.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        server.currentDirectoryURL = directory
        server.arguments = ["-c", script]
        let output = Pipe()
        server.standardOutput = output
        do {
            try server.run()
            // The script prints its port, then serves.
            var line = Data()
            let deadline = Date().addingTimeInterval(20)
            while !line.contains(10), Date() < deadline {
                let bytes = output.fileHandleForReading.availableData
                if bytes.isEmpty { break }
                line.append(bytes)
            }
            guard let newline = line.firstIndex(of: 10),
                  let port = UInt16(String(decoding: line[..<newline], as: UTF8.self)) else {
                throw LookupError(description: "the local Image fixture gave no port")
            }
            return try PhotoLoopback(directory: directory, server: server, port: port)
        } catch {
            stop(server, directory: directory)
            throw error
        }
    }

    func url(_ path: String) -> String { base.appending(path: path).absoluteString }

    var requests: [String] {
        let log = try? String(contentsOf: directory.appending(path: "requests"), encoding: .utf8)
        return log?.split(separator: "\n").map(String.init) ?? []
    }

    func metric(_ name: String) -> String? {
        try? String(contentsOf: directory.appending(path: name), encoding: .utf8)
    }

    func stop() { Self.stop(server, directory: directory) }

    private static func stop(_ server: Process, directory: URL) {
        if server.isRunning {
            server.terminate()
            server.waitUntilExit()
        }
        try? FileManager.default.removeItem(at: directory)
    }

    private static let script = #"""
    import http.server
    import pathlib
    import struct
    import threading
    import zlib

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    def png(width, height, rows):
        header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
        return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) +
                chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))

    # A 2:1 photo with equal red and blue halves.
    sample = png(64, 32, (b"\x00" + b"\xff\x00\x00" * 32 + b"\x00\x00\xff" * 32) * 32)
    log_lock = threading.Lock()

    def write_metric(name, value):
        temp = pathlib.Path(name + ".tmp")
        temp.write_text(str(value))
        temp.replace(name)

    class Fixture(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            with log_lock, open("requests", "a") as log:
                log.write(self.path + "\n")
                for header in ("Cookie", "Referer", "Authorization"):
                    if header in self.headers:
                        log.write(header + "\n")
                if self.path == "/headers" or self.path == "/hops/0":
                    for header in ("User-Agent", "Accept-Language"):
                        write_metric(self.path[1:].replace("/", "-") + "-" + header,
                                     self.headers.get(header, "<absent>"))
            if self.path.startswith("/hops/"):
                hops = int(self.path.split("/")[-1])
                if hops:
                    self.send_response(302)
                    self.send_header("Location", "/hops/" + str(hops - 1))
                    self.end_headers()
                    return
            redirects = {"/redirect": "/picture", "/loop": "/loop",
                         "/credential-redirect": "http://photo-user:secret@127.0.0.1:%d/credential-target" % self.server.server_port,
                         "/file-redirect": "file:///etc/hosts"}
            if self.path in redirects:
                self.send_response(302)
                self.send_header("Location", redirects[self.path])
                self.send_header("Set-Cookie", "photo=true")
                self.end_headers()
                return
            if self.path in ("/auth", "/credential-target") and "Authorization" not in self.headers:
                self.send_response(401)
                self.send_header("WWW-Authenticate", 'Basic realm="photo"')
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            body = sample
            kind = "image/png"
            if self.path == "/broken":
                body = b"not an image"
            elif self.path == "/svg":
                kind = "image/svg+xml"
                body = b'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32"><rect width="64" height="32" fill="red"/></svg>'
            elif self.path == "/dimension":
                body = png(8193, 1, bytes(1 + 8193 * 3))
            elif self.path == "/large":
                body += bytes(8 * 1024 * 1024 + 1 - len(body))
            self.send_response(404 if self.path == "/missing" else 200)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def log_message(self, format, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Fixture)
    print(server.server_port, flush=True)
    server.serve_forever()
    """#
}
#endif

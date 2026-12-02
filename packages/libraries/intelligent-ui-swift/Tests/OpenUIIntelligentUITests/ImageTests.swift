// Image drawn from OpenUI Lang programs, its sources and loader, and the photo
// budget. Ported from openui-rs's ImageDrawingTests, ImageWindowTests,
// PhotoLoaderTests and PhotoBudgetStateTests, with upstream's 7a6869b1f
// policy: a data: URI draws from its own bytes, and a refused or missing
// source shows the empty state.
#if os(macOS)
import ImageIO
import OpenUI
import SwiftUI
import UniformTypeIdentifiers
import XCTest
@testable import OpenUIIntelligentUI

/// The value, or a failure (XCTUnwrap takes no `await`).
func required<T>(_ value: T?, file: StaticString = #filePath, line: UInt = #line) throws -> T {
    try XCTUnwrap(value, file: file, line: line)
}

/// A PNG `width`×`height` with a red left half and a blue right half.
func halvesPNG(width: Int = 64, height: Int = 32) throws -> Data {
    let context = try XCTUnwrap(PhotoRaster.bitmap(width: width, height: height))
    context.setFillColor(CGColor(srgbRed: 1, green: 0, blue: 0, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: width / 2, height: height))
    context.setFillColor(CGColor(srgbRed: 0, green: 0, blue: 1, alpha: 1))
    context.fill(CGRect(x: width / 2, y: 0, width: width - width / 2, height: height))
    let image = try XCTUnwrap(context.makeImage())
    let data = NSMutableData()
    let destination = try XCTUnwrap(CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil))
    CGImageDestinationAddImage(destination, image, nil)
    XCTAssert(CGImageDestinationFinalize(destination))
    return data as Data
}

@MainActor
final class ImageDrawingTests: XCTestCase {
    /// Settles until `condition` holds, up to `seconds`.
    func wait(_ drawn: Drawn, seconds: Double = 5, until condition: () throws -> Bool) rethrows -> Bool {
        let deadline = Date().addingTimeInterval(seconds)
        while Date() < deadline {
            if try condition() { return true }
            drawn.settle(0.1)
        }
        return try condition()
    }

    func testImageUsesItsWidthAndTheUpstreamRatioRange() throws {
        let drawn = Drawn(#"""
        root = Col([Image("", "Default"), Image("", "Wide", 2.5), Image("", "Lower endpoint", 0.2), Image("", "Upper endpoint", 5)], 0)
        """#, width: 150, height: 400)
        XCTAssertEqual(drawn.mounted["Image"], 4)
        for (index, height) in [100.0, 60, 100, 100].enumerated() {
            XCTAssertEqual(try drawn.frame(index).size, CGSize(width: 150, height: height), "\(index)")
        }
    }

    func testImageFillsTheWidthEvenInAStartAlignedColumn() throws {
        let drawn = Drawn(#"root = Col([Image("", "Photo", 2)], 0, "start")"#, width: 400, height: 240)
        XCTAssertEqual(try drawn.frame(0).size, CGSize(width: 400, height: 200))
    }

    func testDirectAndBoxedImagesUseTheMediaRowRatio() throws {
        let drawn = Drawn(#"""
        root = Col([Row([photo, block], 0, "end"), Row([Box([photo]), block], 0, "end")], 0)
        photo = Image("", "Photo", 2)
        block = Box([], null, null, null, null, null, null, 20, 10)
        """#, width: 400, height: 240)
        XCTAssertEqual(try drawn.frame(0, 0).size, CGSize(width: 132, height: 99))
        XCTAssertEqual(try drawn.frame(1, 0, 0).size, CGSize(width: 132, height: 99))
    }

    func testEmptyImageDrawsTheThemeGlyphAndRadius() throws {
        for scheme in [ColorScheme.light, .dark] {
            let drawn = Drawn(#"""
            root = Col([Image("", "Rounded"), Image("file:///ignored", "Square", 1.5, 0)], 0)
            """#, width: 150, height: 220, colorScheme: scheme)
            let theme = scheme == .dark ? IntelligentTheme.dark : .light
            let page: SwiftUI.Color = scheme == .dark ? .black : .white
            let rounded = try drawn.frame(0), square = try drawn.frame(1)
            let fill = try swatch(theme.photoEmpty, over: page)
            XCTAssert(try drawn.pixel(rounded.midX, rounded.minY + 5).isClose(to: fill), "\(scheme) field")
            // The 12-point corner leaves the page; radius 0 fills its corner.
            XCTAssert(try drawn.pixel(rounded.minX + 1, rounded.minY + 1).isClose(to: try swatch(.hex(scheme == .dark ? 0 : 0xffffff), over: page)))
            XCTAssert(try drawn.pixel(square.minX + 1, square.minY + 1).isClose(to: fill), "\(scheme) square corner")
            // The glyph is drawn in the middle, darker (or lighter) than the field.
            let x = rounded.midX, y = rounded.midY
            let glyph = try (-13...13).contains { dy in
                try (-13...13).contains { dx in
                    try !drawn.pixel(x + CGFloat(dx), y + CGFloat(dy)).isClose(to: fill, within: 4)
                }
            }
            XCTAssert(glyph, "\(scheme): no glyph")
        }
    }

    /// Upstream 7a6869b1f: a data: URI draws from its own bytes, with no request.
    func testADataURIDrawsItsBytes() throws {
        let uri = "data:image/png;base64," + (try halvesPNG()).base64EncodedString()
        let drawn = Drawn(#"root = Col([Image("\#(uri)", "Halves", 2, 0)], 0)"#, width: 200, height: 200)
        let frame = try drawn.frame(0)
        XCTAssert(try wait(drawn) {
            let left = try drawn.pixel(frame.minX + frame.width / 4, frame.midY)
            let right = try drawn.pixel(frame.maxX - frame.width / 4, frame.midY)
            return left.r > 200 && left.b < 60 && right.b > 200 && right.r < 60
        }, "the data: photo did not draw")
    }

    func testAnHTTPPhotoLoadsFromLoopbackAndABrokenOneShowsTheEmptyState() throws {
        let server = try PhotoLoopback.start()
        defer { server.stop() }
        let drawn = Drawn(#"""
        root = Col([Image("\#(server.url("picture"))", "Halves", 2, 0), Image("\#(server.url("broken"))", "Broken", 2, 0), Image("\#(server.url("svg"))", "Vector", 2, 0)], 0)
        """#, width: 200, height: 400)
        let photo = try drawn.frame(0), broken = try drawn.frame(1), vector = try drawn.frame(2)
        XCTAssert(try wait(drawn) {
            try drawn.pixel(photo.minX + photo.width / 4, photo.midY).r > 200
                && drawn.pixel(photo.maxX - photo.width / 4, photo.midY).b > 200
        }, "the loopback photo did not draw")
        let fill = try swatch(IntelligentTheme.light.photoEmpty, over: .white)
        // A body that is not an image, and an SVG (no SVG decoder), keep the empty field.
        XCTAssert(try drawn.pixel(broken.minX + 5, broken.minY + 5).isClose(to: fill))
        XCTAssert(try drawn.pixel(vector.minX + 5, vector.minY + 5).isClose(to: fill))
        XCTAssertEqual(Set(server.requests), ["/picture", "/broken", "/svg"])
    }

    func testAStreamingMessageRequestsNothing() throws {
        let server = try PhotoLoopback.start()
        defer { server.stop() }
        let drawn = Drawn(#"root = Col([Image("\#(server.url("picture"))", "Halves")], 0)"#, streaming: true)
        drawn.settle(0.5)
        XCTAssertEqual(server.requests, [])
        drawn.update(#"root = Col([Image("\#(server.url("picture"))", "Halves")], 0)"#)
        XCTAssert(wait(drawn) { server.requests == ["/picture"] })
    }
}

@MainActor
final class PhotoSourceTests: XCTestCase {
    func testSourcesAdmitHTTPAndDataOnly() {
        for refused in ["", "/picture", "//example.org/picture", "ftp://example.org/picture", "file:///etc/hosts",
                        "https://", "javascript:alert(1)", "http://user:secret@example.org/a.png", "blob:x"] {
            XCTAssertNil(PhotoSource(refused), refused)
        }
        XCTAssertEqual(PhotoSource(" HTTPS://example.org/picture "), .web(URL(string: "https://example.org/picture")!))
        XCTAssertEqual(PhotoSource(" DATA:image/png;base64,AAAA#frag "), .inline("image/png;base64,AAAA"))
        XCTAssertEqual(PhotoSource("data:image/png;base64,AA\nAA"), .inline("image/png;base64,AAAA"))
    }

    /// #288: a browser's URL parser removes `.` and `..` path segments before an `<img>` requests it.
    func testSourcesRemoveDotSegmentsAsABrowserDoes() {
        let cases = [
            ("http://example.org/a/../b", "http://example.org/b"),
            ("http://example.org/a/./b/.", "http://example.org/a/b/"),
            ("http://example.org/a/%2e%2E/b/%2E/c", "http://example.org/b/c"),
            ("http://example.org/a/../b?x=/../y#/../z", "http://example.org/b?x=/../y#/../z"),
            ("http://example.org/a/\u{301}/../b", "http://example.org/a/b"),
        ]
        for (source, expected) in cases {
            guard case let .web(url)? = PhotoSource(source) else { return XCTFail(source) }
            XCTAssertEqual(url.absoluteString, expected, source)
        }
    }

    func testDataBytesFollowTheDataURLProcessor() throws {
        XCTAssertEqual(PhotoSource.dataBytes("text/plain,a%20b"), Data("a b".utf8))
        XCTAssertEqual(PhotoSource.dataBytes(",%zz"), Data("%zz".utf8))
        XCTAssertEqual(PhotoSource.dataBytes("image/png;base64,QUJD"), Data("ABC".utf8))
        XCTAssertEqual(PhotoSource.dataBytes("image/png ; BASE64 ,QU JD"), Data("ABC".utf8))
        XCTAssertEqual(PhotoSource.dataBytes(";base64,QUI"), Data("AB".utf8))
        XCTAssertNil(PhotoSource.dataBytes(";base64,Q"))
        XCTAssertNil(PhotoSource.dataBytes(";base64,Q!!="))
        XCTAssertNil(PhotoSource.dataBytes("no comma"))
        // The body limit holds for inline bytes too.
        let over = Data(count: PhotoLimits.bodyBytes + 3).base64EncodedString()
        XCTAssertNil(PhotoSource.dataBytes(";base64," + over))
        let size = try XCTUnwrap(PhotoSize(points: CGSize(width: 128, height: 128), scale: 1))
        let png = try halvesPNG()
        let raster = try XCTUnwrap(PhotoRaster.decode(png, size: size))
        XCTAssertEqual(raster.first.width, 64)
        XCTAssertEqual(raster.first.height, 32)
    }
}

@MainActor
final class PhotoLoaderTests: XCTestCase {
    private func load(_ text: String) async throws -> PhotoRaster? {
        let source = try XCTUnwrap(PhotoSource(text))
        let size = try XCTUnwrap(PhotoSize(points: CGSize(width: 128, height: 128), scale: 1))
        return await PhotoLoader.load(source, size: size)
    }

    func testLoaderDecodesAndFollowsRedirectsWithoutCookies() async throws {
        let server = try PhotoLoopback.start()
        defer { server.stop() }
        let image = try await load(server.url("picture"))
        XCTAssertEqual(image?.first.width, 64)
        let redirected = try await load(server.url("redirect"))
        XCTAssertNotNil(redirected)
        XCTAssertEqual(server.requests, ["/picture", "/redirect", "/picture"])
    }

    func testLoaderRefusesNonHTTPRedirectsAndBoundsLoopsAndSizes() async throws {
        let server = try PhotoLoopback.start()
        defer { server.stop() }
        for path in ["file-redirect", "loop", "broken", "large", "dimension"] {
            let image = try await load(server.url(path))
            XCTAssertNil(image, path)
        }
        XCTAssertEqual(server.requests, ["/file-redirect", "/loop", "/broken", "/large", "/dimension"])
    }

    func testBodyDecodesAt404AndAfterTwentyRedirects() async throws {
        let server = try PhotoLoopback.start()
        defer { server.stop() }
        let missing = try await load(server.url("missing"))
        let twenty = try await load(server.url("hops/20"))
        let twentyOne = try await load(server.url("hops/21"))
        XCTAssertNotNil(missing)
        XCTAssertNotNil(twenty)
        XCTAssertNil(twentyOne)
        XCTAssertEqual(server.metric("hops-0-User-Agent"), "Image")
        XCTAssertEqual(server.metric("hops-0-Accept-Language"), "*")
    }

    func testRequestsRefuseCredentials() async throws {
        let server = try PhotoLoopback.start()
        defer { server.stop() }
        let redirect = try await load(server.url("credential-redirect"))
        let challenged = try await load(server.url("auth"))
        XCTAssertNil(redirect)
        XCTAssertNil(challenged)
        XCTAssertFalse(server.requests.contains("Authorization"))
        XCTAssertFalse(server.requests.contains("Cookie"))
        XCTAssertFalse(server.requests.contains("/credential-target"))
    }

    func testADataURILoadsWithoutTheNetwork() async throws {
        let image = try await load("data:image/png;base64," + (try halvesPNG(width: 10, height: 20)).base64EncodedString())
        XCTAssertEqual(image?.first.width, 10)
        XCTAssertEqual(image?.first.height, 20)
    }
}

/// The budget's state machine with an injected loader.
@MainActor
final class PhotoBudgetTests: XCTestCase {
    private var violations: [String] = []

    override func setUp() async throws {
        violations = []
        PhotoBudget.onViolation = { [weak self] in self?.violations += $0 }
    }

    override func tearDown() async throws {
        PhotoBudget.onViolation = nil
        XCTAssertEqual(violations, [])
    }

    private func raster(bytes: Int) throws -> PhotoRaster {
        let side = Int(Double(bytes / 4).squareRoot())
        let image = try XCTUnwrap(PhotoRaster.bitmap(width: max(1, side), height: max(1, side))?.makeImage())
        return PhotoRaster(first: image, animation: nil, bytes: image.bytesPerRow * image.height)
    }

    func testAtMostFourLoadsRunAndAReleaseAdmitsTheNext() async throws {
        let budget = PhotoBudget()
        let scope = budget.makeScope()
        var reservations: [PhotoBudget.Reservation] = []
        for _ in 0..<4 { reservations.append(try required(await scope.reserve())) }
        XCTAssertEqual(budget.active, 4)
        XCTAssertEqual(budget.charged, 4 * PhotoLimits.decodedImageBytes)
        let fifth = Task { await scope.reserve() }
        await Task.yield()
        XCTAssertEqual(budget.queued, 1)
        reservations[0].release()
        let admitted = await fifth.value
        XCTAssertNotNil(admitted)
        XCTAssertEqual(budget.active, 4)
        scope.cancel()
        XCTAssertEqual(budget.active, 0)
        XCTAssertEqual(budget.charged, 0)
    }

    func testALoadedRasterChargesItsBytesAndAReleaseClearsIt() async throws {
        let budget = PhotoBudget()
        let scope = budget.makeScope()
        let reservation = try required(await scope.reserve())
        let small = try raster(bytes: 4096)
        let size = try XCTUnwrap(PhotoSize(points: CGSize(width: 32, height: 32), scale: 1))
        let loaded = await reservation.load(.inline(""), size: size) { _, _ in small }
        XCTAssert(loaded)
        XCTAssertEqual(budget.charged, small.bytes)
        XCTAssertEqual(budget.active, 0)
        XCTAssertNotNil(reservation.raster)
        // A slot serves one load.
        let again = await reservation.load(.inline(""), size: size) { _, _ in small }
        XCTAssertFalse(again)
        reservation.release()
        XCTAssertNil(reservation.raster)
        XCTAssertEqual(budget.charged, 0)
    }

    func testAFailedOrOversizedLoadReleasesItsHold() async throws {
        let budget = PhotoBudget()
        let scope = budget.makeScope()
        let size = try XCTUnwrap(PhotoSize(points: CGSize(width: 32, height: 32), scale: 1))
        let failing = try required(await scope.reserve())
        let failed = await failing.load(.inline(""), size: size) { _, _ in nil }
        XCTAssertFalse(failed)
        let big = try raster(bytes: PhotoLimits.decodedImageBytes + 64 * 1024)
        let oversized = try required(await scope.reserve())
        let over = await oversized.load(.inline(""), size: size) { _, _ in big }
        XCTAssertFalse(over)
        XCTAssertEqual(budget.charged, 0)
        XCTAssertEqual(budget.active, 0)
    }

    func testAClosedBudgetAdmitsNothingUntilReopened() async throws {
        let budget = PhotoBudget()
        let scope = budget.makeScope()
        let held = try required(await scope.reserve())
        budget.close()
        XCTAssertEqual(budget.charged, 0)
        XCTAssertFalse(scope.isCurrent)
        let refused = await budget.makeScope().reserve()
        XCTAssertNil(refused)
        budget.reopen()
        let admitted = await budget.makeScope().reserve()
        XCTAssertNotNil(admitted)
        withExtendedLifetime(held) {}
    }
}
#endif

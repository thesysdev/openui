// The library's one Reduce Motion value (Theme/ReduceMotion.swift). Users get
// the system's setting; only tests, through @testable, pin it.
import Foundation
@_spi(OpenUIIntelligentUIParts) @testable import OpenUIIntelligentUI
import SwiftUI
import Testing

@Suite @MainActor struct ReduceMotionTests {
    // SwiftUI's accessibilityReduceMotion is read-only, so a test can't put the
    // system in both states. The rule itself is checked in both.
    @Test func withoutAnOverrideTheSeamIsTheSystemValueInBothStates() {
        for system in [false, true] {
            #expect(ReduceMotion.resolve(override: nil, system: system) == system, "system \(system)")
            for pinned in [false, true] {
                #expect(ReduceMotion.resolve(override: pinned, system: system) == pinned,
                        "system \(system), pinned \(pinned)")
            }
        }
        var environment = EnvironmentValues()
        #expect(environment.reduceMotionOverride == nil)
        #expect(environment.reducesMotion == environment.accessibilityReduceMotion)
        environment.reduceMotionOverride = !environment.accessibilityReduceMotion
        #expect(environment.reducesMotion != environment.accessibilityReduceMotion)
    }

    // Every Reduce Motion branch reads the seam, so a test can pin it. A branch
    // that read the system directly would follow the machine again.
    @Test func onlyTheSeamReadsTheSystemReduceMotionSetting() throws {
        var sources = URL(fileURLWithPath: #filePath)
        for _ in 0..<3 { sources.deleteLastPathComponent() }
        sources.append(path: "Sources/OpenUIIntelligentUI")
        let readers = ["accessibilityReduceMotion", "accessibilityDisplayShouldReduceMotion", "isReduceMotionEnabled"]
        let files = try #require(FileManager.default.enumerator(at: sources, includingPropertiesForKeys: nil))
        var scanned = 0
        var offenders: [String] = []
        for case let file as URL in files where file.pathExtension == "swift" {
            scanned += 1
            let source = try String(contentsOf: file, encoding: .utf8)
            if file.lastPathComponent != "ReduceMotion.swift", readers.contains(where: { source.contains($0) }) {
                offenders.append(file.lastPathComponent)
            }
        }
        #expect(scanned > 5, "scanned only \(scanned) Swift files under \(sources.path)")
        #expect(offenders == [])
    }
}
